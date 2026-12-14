import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { hh } from '@originacion/contracts';
import { filter, map, startWith } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CAMBIOS_PENDIENTES } from '../auth/cambios-pendientes';
import { ModalService } from '../../shared/modal/modal.service';
import { ToastService } from '../../shared/toast/toast.service';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { ExcepcionesStore } from '../../state/excepciones.store';
import { PresenciaService } from '../../state/presencia.service';
import { ToastHostComponent } from '../../shared/toast/toast-host.component';
import { UiBanner } from '../../shared/ui/banner/ui-banner';
import { UiSavebar } from '../../shared/ui/savebar/ui-savebar';
import { Features } from './features';
import { FlujoGuardado } from './guardar-cambios/flujo-guardado';
import { IconoVista } from './icono-vista';
import { MenuColapsado } from './menu-colapsado';
import { KpisCabecera } from './kpis-cabecera/kpis-cabecera';
import { PresenciaAvatares } from './presencia-avatares/presencia-avatares';
import { ProcesoMaestro, textoDetencion } from './proceso-maestro/proceso-maestro';
import { SwitchMaestro } from './switch-maestro/switch-maestro';
import { VIEWS, VistaId, esVistaId } from './views';

/** Textos de la barra de guardado: "3 cambios sin guardar" y su detalle por pantalla. */
export function detalleCambios(cambios: Readonly<Partial<Record<VistaId, number>>>): string {
  return (Object.keys(VIEWS) as VistaId[])
    .flatMap((vista) => ((cambios[vista] ?? 0) > 0 ? [`${VIEWS[vista].title}: ${cambios[vista]}`] : []))
    .join(' · ');
}

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ToastHostComponent,
    KpisCabecera,
    IconoVista,
    UiBanner,
    UiSavebar,
    SwitchMaestro,
    PresenciaAvatares,
  ],
  host: { '[class.menu-colapsado]': 'colapsado()' },
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class ShellComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly features = inject(Features);
  protected readonly auth = inject(AuthService);
  private readonly modal = inject(ModalService);
  private readonly cambiosPendientes = inject(CAMBIOS_PENDIENTES);

  private readonly store = inject(ConfiguracionStore);
  private readonly excepciones = inject(ExcepcionesStore);
  protected readonly proceso = inject(ProcesoMaestro);
  /** Otros analistas conectados (avatares de la topbar); el servicio late mientras hay sesión. */
  protected readonly presencia = inject(PresenciaService);

  protected readonly menu = inject(MenuColapsado);
  protected readonly colapsado = this.menu.colapsado;

  protected readonly textoDetencion = textoDetencion;

  protected readonly guardado = inject(FlujoGuardado);
  private readonly toast = inject(ToastService);

  /** Horario de bloqueo de edición (`p_bloqueo`): banner, controles de solo lectura y aviso al cruzar el límite. */
  protected readonly bloqueo = this.store.bloqueo;
  protected readonly hh = hh;
  protected readonly tituloGuardar = computed(() =>
    this.bloqueo().locked ? `Edición bloqueada hasta las ${hh(this.bloqueo().b)}` : '',
  );
  private bloqueoAnterior: boolean | null = null;

  constructor() {
    // Aviso al empezar y al terminar el bloqueo. El primer valor solo marca el punto de partida (como el prototipo).
    effect(() => {
      if (!this.store.cargada()) {
        return;
      }
      const { locked, b } = this.bloqueo();
      const previo = this.bloqueoAnterior;
      this.bloqueoAnterior = locked;
      if (previo === null || previo === locked) {
        return;
      }
      untracked(() =>
        this.toast.mostrar(
          locked ? `🔒 Comenzó el bloqueo de edición (hasta las ${hh(b)})` : 'Terminó el bloqueo: ya puedes modificar',
        ),
      );
    });
  }

  /** Cantidad de cambios pendientes por sección (punto en el menú si es mayor que 0). */
  protected readonly puntos = computed(() => ({
    ...this.store.cambiosPorSeccion(),
    excepciones: this.excepciones.cantidad(),
  }));

  /** Total de cambios sin guardar (lo que cuenta la barra de guardado). */
  protected readonly totalCambios = computed(() => {
    const p = this.puntos();
    return p.restricciones + p.novedades + p.excepciones + p.parametros;
  });
  protected readonly detalleCambios = computed(() => detalleCambios(this.puntos()));

  /** Campos que el usuario edita y otro analista guardó (banner `remote`). */
  protected readonly camposRemotos = computed(() => Object.keys(this.store.remotos()).length);

  /** La barra de guardado se deshabilita para el Lector y mientras se guarda. */
  protected readonly guardadoBloqueado = computed(() => !this.store.puedeEditar() || this.guardado.ocupado());

  protected readonly vistaId = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.leerVista()),
      startWith(this.leerVista()),
    ),
    { requireSync: true },
  );

  protected readonly vista = computed(() => {
    const id = this.vistaId();
    return id ? VIEWS[id] : null;
  });

  /** Los KPI se ven en todas las pantallas de configuración, no en el monitoreo ni en el catálogo de variables. */
  protected readonly conKpis = computed(
    () => this.vistaId() !== 'monitoreo' && this.vistaId() !== 'variables' && this.vistaId() !== 'usuarios',
  );

  /** Lee `data.view` de la ruta hija activa más profunda. */
  private leerVista(): VistaId | null {
    let actual = this.route.snapshot;
    while (actual.firstChild) {
      actual = actual.firstChild;
    }
    const id: unknown = actual.data['view'];
    return esVistaId(id) ? id : null;
  }

  /** Cerrar sesión: avisa si hay cambios sin guardar (textos del prototipo) y, al confirmar, cierra la sesión. */
  protected async salir(): Promise<void> {
    const confirmado = await this.modal.abrir({
      titulo: 'Cerrar sesión',
      texto: textoCierreSesion(this.cambiosPendientes()),
      okEtiqueta: 'Cerrar sesión',
      peligro: true,
      comentario: false,
    });
    if (confirmado) {
      // El DELETE de presencia necesita el token: va antes de que `cerrarSesion` lo borre.
      this.presencia.salir();
      await this.auth.cerrarSesion();
    }
  }
}

/** Texto del aviso de cierre de sesión: `n` es la cantidad de cambios sin guardar; `true`, hay pero no se sabe cuántos. */
function textoCierreSesion(pendientes: number | boolean): string {
  if (pendientes === true) {
    return 'Tienes <b>cambios sin guardar</b>. Si cierras sesión ahora, se perderán.';
  }
  const n = pendientes || 0;
  if (n <= 0) {
    return '¿Quieres cerrar tu sesión?';
  }
  return `Tienes <b>${n} ${n === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}</b>. Si cierras sesión ahora, ${n === 1 ? 'se perderá' : 'se perderán'}.`;
}

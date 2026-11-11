import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CAMBIOS_PENDIENTES } from '../auth/cambios-pendientes';
import { ModalService } from '../../shared/modal/modal.service';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { ToastHostComponent } from '../../shared/toast/toast-host.component';
import { UiBanner } from '../../shared/ui/banner/ui-banner';
import { UiSavebar } from '../../shared/ui/savebar/ui-savebar';
import { Features } from './features';
import { FlujoGuardado } from './guardar-cambios/flujo-guardado';
import { KpisCabecera } from './kpis-cabecera/kpis-cabecera';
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
    UiBanner,
    UiSavebar,
    SwitchMaestro,
  ],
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
  protected readonly proceso = inject(ProcesoMaestro);

  protected readonly textoDetencion = textoDetencion;

  protected readonly guardado = inject(FlujoGuardado);

  /** Cantidad de cambios pendientes por sección (punto en el menú si es mayor que 0). */
  protected readonly puntos = this.store.cambiosPorSeccion;

  /** Total de cambios sin guardar (lo que cuenta la barra de guardado). */
  protected readonly totalCambios = computed(() => {
    const p = this.puntos();
    return p.restricciones + p.novedades + p.excepciones + p.parametros;
  });
  protected readonly detalleCambios = computed(() => detalleCambios(this.puntos()));

  /** Campos que el usuario edita y otro analista guardó (banner `remote`). */
  protected readonly camposRemotos = computed(() => Object.keys(this.store.remotos()).length);

  /** La barra de guardado se deshabilita para el Lector y mientras se guarda. */
  protected readonly guardadoBloqueado = computed(() => !this.auth.puedeEditar() || this.guardado.ocupado());

  private readonly vistaId = toSignal(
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

  /** Los KPI se ven en todas las pantallas de configuración, no en el monitoreo. */
  protected readonly conKpis = computed(() => this.vistaId() !== 'monitoreo');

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

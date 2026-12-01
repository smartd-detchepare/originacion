import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { clp, fmtVal, limitesMonto, limitesSlider, type LimitesBarra } from '@originacion/contracts';
import { escaparHtml } from '../../../shared/escapar-html';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { UiEmpty } from '../../../shared/ui/empty/ui-empty';
import { ConfiguracionStore, type ResultadoLimites } from '../../../state/configuracion.store';
import { GRUPOS_RESTRICCION } from '../../restricciones/grupos';
import { CamposLimites } from './campos-limites';
import { EstadoLimites } from './estado-limites';

/** Una barra de Restricciones: deslizador o «Monto tolerado» de una ventana. */
interface FilaBarra {
  readonly id: string;
  readonly grupo: string;
  readonly regla: string;
  readonly barra: string;
  readonly limites: LimitesBarra;
  readonly formato: (valor: number) => string;
  readonly valor: string;
}

const ETIQUETA_GRUPO: Readonly<Record<string, string>> = Object.fromEntries(
  GRUPOS_RESTRICCION.map((g) => [g.clave, g.etiqueta]),
);
const AVISO_SUCIO =
  'Esta barra tiene cambios sin guardar en Restricciones. Guárdalos o descártalos antes de cambiar sus límites.';
const NO_VALIDO = 'Los límites no son válidos.';

/**
 * Pestaña «Límites de barras» del catálogo (solo Admin): una fila por barra de Restricciones con su mínimo, su
 * máximo y su valor actual guardado. «Editar» abre un modal con Mínimo y Máximo y guarda al instante.
 */
@Component({
  selector: 'app-limites-barras',
  imports: [UiEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './limites-barras.html',
  host: { class: 'block' },
})
export class LimitesBarras {
  private readonly store = inject(ConfiguracionStore);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  protected readonly cargada = this.store.cargada;
  protected readonly errorCarga = signal(false);

  protected readonly filas = computed<readonly FilaBarra[]>(() =>
    this.store.items().flatMap((item): FilaBarra[] => {
      if (item.seccion !== 'restricciones') return [];
      const grupo = ETIQUETA_GRUPO[item.grupo ?? ''] ?? item.grupo ?? '';
      if (item.tipo === 'slider') {
        const def = item.definicion;
        return [
          {
            id: item.id,
            grupo,
            regla: item.nombre,
            barra: def.label ?? item.nombre,
            limites: limitesSlider({ definicion: def, data: item.data }),
            formato: (v) => fmtVal(def, v),
            valor: fmtVal(def, item.data.value),
          },
        ];
      }
      if (item.tipo === 'window' && item.definicion.hasMonto) {
        return [
          {
            id: item.id,
            grupo,
            regla: item.nombre,
            barra: 'Monto tolerado',
            limites: limitesMonto({ data: item.data }),
            formato: clp,
            valor: clp(item.data.monto ?? 0),
          },
        ];
      }
      return [];
    }),
  );

  constructor() {
    if (!this.store.cargada() && !this.store.cargando()) {
      void this.cargar();
    }
  }

  protected async cargar(): Promise<void> {
    this.errorCarga.set(false);
    try {
      await this.store.cargar();
    } catch {
      this.errorCarga.set(true);
    }
  }

  protected async editar(fila: FilaBarra): Promise<void> {
    if (this.store.dirtyIds().includes(fila.id)) {
      this.toast.mostrar(AVISO_SUCIO);
      return;
    }
    const estado = new EstadoLimites(fila.limites, fila.formato);
    const resultado = await this.modal.abrir({
      titulo: `Límites de ${fila.barra}`,
      texto: `<b>${escaparHtml(fila.regla)}</b>. El valor actual se ajusta si queda fuera. El cambio queda registrado en la auditoría.`,
      contenido: CamposLimites,
      entradas: { estado },
      okEtiqueta: 'Guardar',
      comentario: false,
      alConfirmar: () => {
        if (estado.hayErrores()) return false;
        if (estado.sinCambios()) {
          estado.general.set('No hay cambios que guardar.');
          return false;
        }
        return true;
      },
    });
    if (!resultado) return;
    this.avisar(await this.store.guardarLimites(fila.id, estado.valores()));
  }

  private avisar(resultado: ResultadoLimites): void {
    switch (resultado.tipo) {
      case 'ok':
        this.toast.mostrar('Límites guardados');
        break;
      case 'conflicto':
        this.toast.mostrar(
          'La barra cambió: otro usuario la modificó. Se cargó la versión actual; revisa y vuelve a intentar.',
        );
        break;
      case 'sucio':
        this.toast.mostrar(AVISO_SUCIO);
        break;
      case 'bloqueo':
        this.toast.mostrar('La edición está bloqueada por horario. Inténtalo más tarde.');
        break;
      case 'sin-permiso':
        this.toast.mostrar('No tienes permiso para cambiar los límites.');
        break;
      case 'validacion':
        this.toast.mostrar(resultado.mensaje || NO_VALIDO);
        break;
      case 'error':
        this.toast.mostrar('No se pudieron guardar los límites. Inténtalo de nuevo.');
        break;
    }
  }
}

import { ChangeDetectionStrategy, Component, ElementRef, effect, input, signal, viewChild } from '@angular/core';
import { TIPO_EXCEPCION_TXT, type TipoExcepcion } from '@originacion/contracts';
import { UiSegmented, type OpcionSegmentada } from '../../../shared/ui/segmented/ui-segmented';
import { AYUDA_TIPO, type ErrorFormulario } from '../validacion';

/** Lo que el usuario escribe en el formulario; el llamador lo crea, lo pasa al componente y lo lee al confirmar. */
export class EstadoFormulario {
  readonly rut = signal('');
  readonly tipo = signal<TipoExcepcion>('SIEMPRE');
  readonly motivo = signal('');
  readonly hasta = signal('');
  readonly error = signal<ErrorFormulario | null>(null);
}

const OPCIONES: readonly OpcionSegmentada[] = (['SIEMPRE', 'NUNCA'] as const).map((t) => ({
  valor: t,
  etiqueta: TIPO_EXCEPCION_TXT[t],
}));

/**
 * Formulario de "Agregar RUT" y "Editar RUT" (`ex-form` del prototipo). Se muestra dentro de `ModalService`; la
 * validación la hace el llamador en `alConfirmar` y deja el error en `estado.error`.
 */
@Component({
  selector: 'app-excepcion-form',
  imports: [UiSegmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './excepcion-form.html',
  styleUrl: './excepcion-form.scss',
  host: { class: 'block' },
})
export class ExcepcionForm {
  readonly estado = input.required<EstadoFormulario>();
  /** `editar` muestra el RUT fijo en vez del campo de RUT. */
  readonly modo = input<'agregar' | 'editar'>('agregar');
  /** RUT con formato (`12.345.678-5`), solo en modo `editar`. */
  readonly rutTexto = input('');
  /** Fecha mínima del campo de vigencia (hoy); vacío = sin mínimo. */
  readonly minimo = input('');

  protected readonly opciones = OPCIONES;
  protected readonly ayuda = AYUDA_TIPO;

  private readonly campoRut = viewChild<ElementRef<HTMLTextAreaElement>>('campoRut');
  private readonly campoMotivo = viewChild<ElementRef<HTMLInputElement>>('campoMotivo');
  private readonly campoHasta = viewChild<ElementRef<HTMLInputElement>>('campoHasta');

  constructor() {
    // Al fallar una validación el foco va al campo con el error.
    effect(() => {
      const error = this.estado().error();
      const campo =
        error?.campo === 'rut' ? this.campoRut() : error?.campo === 'motivo' ? this.campoMotivo() : this.campoHasta();
      if (error) {
        campo?.nativeElement.focus();
      }
    });
  }

  protected escribir(campo: 'rut' | 'motivo' | 'hasta', evento: Event): void {
    const valor = (evento.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.estado()[campo].set(valor);
  }

  protected elegirTipo(valor: string): void {
    this.estado().tipo.set(valor as TipoExcepcion);
  }
}

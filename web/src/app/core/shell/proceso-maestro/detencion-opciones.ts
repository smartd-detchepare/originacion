import { ChangeDetectionStrategy, Component, input, type WritableSignal } from '@angular/core';

/** Lo que el usuario elige en el modal "Detener proceso"; el llamador crea las señales y las lee al confirmar. */
export interface EstadoDetencion {
  /** Fecha `YYYY-MM-DD` hasta la que se detiene (entre hoy y hoy + 7 días). */
  readonly hasta: WritableSignal<string>;
}

/**
 * Contenido propio del modal "Detener proceso" (`extra` del prototipo): detener hasta una fecha, de hoy a
 * hoy + 7 días (`DIAS_MAX_DETENCION`). Se muestra con la opción `contenido` de `ModalService`.
 */
@Component({
  selector: 'app-detencion-opciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './detencion-opciones.html',
})
export class DetencionOpciones {
  readonly estado = input.required<EstadoDetencion>();
  /** Fecha mínima (hoy en la zona de negocio, `YYYY-MM-DD`). */
  readonly minimo = input.required<string>();
  /** Fecha máxima (hoy + 7 días, `YYYY-MM-DD`). */
  readonly maximo = input.required<string>();

  protected escribir(evento: Event): void {
    this.estado().hasta.set((evento.target as HTMLInputElement).value);
  }
}

import { ChangeDetectionStrategy, Component, input, type WritableSignal } from '@angular/core';

export type ModoDetencion = 'fecha' | 'indef';

/** Lo que el usuario elige en el modal "Detener proceso"; el llamador crea las señales y las lee al confirmar. */
export interface EstadoDetencion {
  readonly modo: WritableSignal<ModoDetencion>;
  /** Fecha `YYYY-MM-DD` (solo cuenta con `modo === 'fecha'`). */
  readonly hasta: WritableSignal<string>;
}

/**
 * Contenido propio del modal "Detener proceso" (`extra` del prototipo): detener hasta una fecha o indefinidamente.
 * Se muestra con la opción `contenido` de `ModalService`.
 */
@Component({
  selector: 'app-detencion-opciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './detencion-opciones.html',
  styleUrl: './detencion-opciones.scss',
})
export class DetencionOpciones {
  readonly estado = input.required<EstadoDetencion>();
  /** Fecha mínima (hoy en la zona de negocio, `YYYY-MM-DD`). */
  readonly minimo = input.required<string>();

  protected elegir(modo: ModoDetencion): void {
    this.estado().modo.set(modo);
  }

  protected escribir(evento: Event): void {
    this.estado().hasta.set((evento.target as HTMLInputElement).value);
  }
}

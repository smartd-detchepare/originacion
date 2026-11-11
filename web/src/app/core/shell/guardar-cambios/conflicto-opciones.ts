import { ChangeDetectionStrategy, Component, input, type WritableSignal } from '@angular/core';
import type { EleccionConflicto } from '../../../state/configuracion.store';

/** Un ítem en conflicto, con los textos de las dos versiones (el de la persona que edita y el del otro analista). */
export interface VistaConflicto {
  readonly id: string;
  readonly nombre: string;
  readonly codigo: string;
  /** Mi valor (borrador) y quién soy. */
  readonly mio: string;
  readonly miQuien: string;
  /** Valor del otro analista, su nombre y el detalle de su versión (`v7 · hace 1 min`). */
  readonly suyo: string;
  readonly suyoQuien: string;
  readonly suyoDetalle: string;
}

/** Elección por ítem (por id); el llamador crea la señal y la lee al confirmar. */
export type EleccionesConflicto = WritableSignal<Readonly<Record<string, EleccionConflicto>>>;

/**
 * Contenido del modal "Conflicto de edición" (`extra` de `resolveConflicts` del prototipo): por cada ítem, elegir
 * entre "Mantener el mío" y "Usar el de <analista>". Se muestra con la opción `contenido` de `ModalService`.
 */
@Component({
  selector: 'app-conflicto-opciones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conflicto-opciones.html',
  styleUrl: './conflicto-opciones.scss',
})
export class ConflictoOpciones {
  readonly conflictos = input.required<readonly VistaConflicto[]>();
  readonly elecciones = input.required<EleccionesConflicto>();

  protected elegir(id: string, eleccion: EleccionConflicto): void {
    this.elecciones().update((actual) => ({ ...actual, [id]: eleccion }));
  }

  protected eleccion(id: string): EleccionConflicto {
    return this.elecciones()()[id] ?? 'mio';
  }
}

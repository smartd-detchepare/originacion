import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** Barra de cambios sin guardar (`#savebar` del prototipo). */
@Component({
  selector: 'ui-savebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-savebar.html',
  styleUrl: './ui-savebar.scss',
})
export class UiSavebar {
  /** Cantidad de cambios sin guardar. */
  readonly total = input(0);
  /** Detalle por sección, por ejemplo "Restricciones: 2 · Novedades: 1". */
  readonly detalle = input('');
  readonly visible = input(false);
  /** Deshabilita el botón Guardar (por ejemplo, durante el bloqueo de edición). */
  readonly bloqueado = input(false);
  readonly tituloGuardar = input('');
  readonly descartar = output<void>();
  readonly guardar = output<void>();

  protected readonly texto = computed(() => `${this.total()} ${this.total() === 1 ? 'cambio' : 'cambios'} sin guardar`);
}

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Estado vacío (`.empty` del prototipo). El mensaje se proyecta; la acción es opcional (por ejemplo, "Limpiar filtros"). */
@Component({
  selector: 'ui-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-empty.html',
  styleUrl: './ui-empty.scss',
  host: { class: 'block' },
})
export class UiEmpty {
  /** Texto del botón de acción; sin valor, no se muestra. */
  readonly accion = input<string | null>(null);
  readonly accionar = output<void>();
}

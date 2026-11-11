import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { UiAvatar } from '../avatar/ui-avatar';
import { UiTooltipGrafico } from '../tooltip-grafico/tooltip-grafico';

export interface FilaBarra {
  etiqueta: string;
  valor: number;
  /** Texto del tooltip; `\n` separa líneas. */
  tt: string;
  /** Si es verdadero, antecede la etiqueta con el avatar (iniciales) de la persona. */
  avatar?: boolean;
}

/** Barras horizontales (`.hbars` del prototipo): una fila por categoría, con tooltip. */
@Component({
  selector: 'ui-hbars',
  imports: [UiTooltipGrafico, UiAvatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-hbars.html',
  host: { class: 'block' },
})
export class UiHbars {
  readonly filas = input.required<readonly FilaBarra[]>();

  protected readonly maximo = computed(() => Math.max(1, ...this.filas().map((f) => f.valor)));
}

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { UiTooltipGrafico } from '../tooltip-grafico/tooltip-grafico';

export interface ColumnaGrafico {
  valor: number;
  /** Texto del tooltip; `\n` separa líneas. */
  tt: string;
}

/** Desde cuántas columnas el gráfico se vuelve denso (menos espacio entre columnas). */
export const COLUMNAS_DENSO = 45;

/** Tope del eje Y: el menor par mayor o igual al máximo (mínimo 2), para que la marca del medio sea entera. */
export function topEje(columnas: readonly ColumnaGrafico[]): number {
  const max = Math.max(1, ...columnas.map((c) => c.valor));
  return Math.max(2, Math.ceil(max / 2) * 2);
}

/** Gráfico de columnas de una serie (`.colchart` del prototipo) con tooltip por columna. */
@Component({
  selector: 'ui-col-chart',
  imports: [UiTooltipGrafico],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-col-chart.html',
  host: { class: 'block' },
})
export class UiColChart {
  readonly columnas = input.required<readonly ColumnaGrafico[]>();
  /** Marcas del eje X (por ejemplo, primer día, día del medio y último día). */
  readonly ejeX = input<readonly string[]>([]);
  readonly etiqueta = input<string | null>(null);

  protected readonly top = computed(() => topEje(this.columnas()));
  protected readonly denso = computed(() => this.columnas().length > COLUMNAS_DENSO);
}

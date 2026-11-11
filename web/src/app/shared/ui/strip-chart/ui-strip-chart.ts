import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { COLUMNAS_DENSO } from '../col-chart/ui-col-chart';
import { UiTooltipGrafico } from '../tooltip-grafico/tooltip-grafico';

export type EstadoCelda = 'ok' | 'error' | 'detenida' | 'none';

export interface CeldaStrip {
  estado: EstadoCelda;
  /** Texto del tooltip; `\n` separa líneas. */
  tt: string;
}

/** Ícono de cada estado (el estado no depende solo del color); la tira densa no los muestra. */
export const ICONO_ESTADO: Readonly<Record<EstadoCelda, string>> = { ok: '✓', error: '!', detenida: '–', none: '' };

/** Tira de un cuadro por día (`.strip` del prototipo): estado con color, ícono y tooltip. */
@Component({
  selector: 'ui-strip-chart',
  imports: [UiTooltipGrafico],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-strip-chart.html',
  host: { class: 'block' },
})
export class UiStripChart {
  readonly celdas = input.required<readonly CeldaStrip[]>();
  readonly ejeX = input<readonly string[]>([]);
  readonly etiqueta = input<string | null>(null);

  protected readonly icono = ICONO_ESTADO;
  protected readonly denso = computed(() => this.celdas().length > COLUMNAS_DENSO);
  protected readonly columnas = computed(() => `repeat(${this.celdas().length}, minmax(0, 1fr))`);
}

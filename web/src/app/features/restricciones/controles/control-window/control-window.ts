import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { clp, mesesTxt } from '@originacion/contracts';
import { UiSelect, type OpcionSelect } from '../../../../shared/ui/select/ui-select';
import { UiSlider } from '../../../../shared/ui/slider/ui-slider';
import type { DataWindow, DefinicionWindow } from '../tipos';

/** Tope, paso y formato del monto tolerado (fijos en el prototipo). */
const MONTO_MAX = 2_000_000;
const MONTO_PASO = 50_000;

/** Control `window`: ventana de observación (meses) y, si la regla lo pide, monto tolerado. */
@Component({
  selector: 'app-control-window',
  imports: [UiSelect, UiSlider],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-window.html',
  styleUrl: './control-window.scss',
})
export class ControlWindow {
  readonly definicion = input.required<DefinicionWindow>();
  readonly data = model.required<DataWindow>();
  readonly deshabilitado = input(false);

  protected readonly montoMax = MONTO_MAX;
  protected readonly montoPaso = MONTO_PASO;
  protected readonly clp = clp;

  protected readonly opciones = computed<readonly OpcionSelect<number>[]>(() =>
    this.definicion().buckets.map((m) => ({ valor: m, etiqueta: m === 1 ? 'Último mes' : 'Últimos ' + mesesTxt(m) })),
  );

  /** Valor fijo cuando hay una sola ventana (o corte semanal), igual al prototipo. */
  protected readonly ventanaFija = computed(() => {
    const [unica] = this.definicion().buckets;
    return unica === undefined ? 'Corte semanal CMF' : 'Último ' + mesesTxt(unica).replace('1 mes', 'mes');
  });

  protected readonly textoMonto = computed(() => {
    const monto = this.data().monto;
    return monto ? `Excluye sobre ${clp(monto)}` : '$0 · cualquier monto excluye';
  });

  protected cambiarMeses(meses: number): void {
    this.data.set({ ...this.data(), meses });
  }

  protected cambiarMonto(monto: number): void {
    this.data.set({ ...this.data(), monto });
  }
}

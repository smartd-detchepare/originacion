import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { clp, limitesMonto, mesesTxt } from '@originacion/contracts';
import { UiSelect, type OpcionSelect } from '../../../../shared/ui/select/ui-select';
import { UiSlider } from '../../../../shared/ui/slider/ui-slider';
import type { DataWindow, DefinicionWindow } from '../tipos';

/** La ventana de observación está oculta (la elige el selector de columnas); el código se conserva por si vuelve. */
const MOSTRAR_VENTANA = false;

/** Control `window`: monto tolerado si la regla lo pide y, oculta, la ventana de observación. */
@Component({
  selector: 'app-control-window',
  imports: [UiSelect, UiSlider],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-window.html',
  host: { class: 'block' },
})
export class ControlWindow {
  readonly definicion = input.required<DefinicionWindow>();
  readonly data = model.required<DataWindow>();
  readonly deshabilitado = input(false);

  protected readonly mostrarVentana = MOSTRAR_VENTANA;
  /** Límites efectivos del monto tolerado: los de la data o, si faltan, 0 y 2.000.000 en pasos de 50.000. */
  protected readonly limitesMonto = computed(() => limitesMonto({ data: this.data() }));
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

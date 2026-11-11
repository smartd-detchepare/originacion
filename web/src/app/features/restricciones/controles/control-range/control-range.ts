import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { fmtVal } from '@originacion/contracts';
import { UiSliderDoble } from '../../../../shared/ui/slider/ui-slider-doble';
import type { DataRange, DefinicionRange } from '../tipos';

/**
 * Control `range`: dos valores `[desde, hasta]` en una escala. Sirve a la restricción de edad ("Permitido entre") y a
 * la ventana de horas de los parámetros ("Bloqueado entre", con `rotulo`).
 */
@Component({
  selector: 'app-control-range',
  imports: [UiSliderDoble],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-range.html',
  styleUrl: './control-range.scss',
})
export class ControlRange {
  readonly definicion = input.required<DefinicionRange>();
  readonly data = model.required<DataRange>();
  readonly deshabilitado = input(false);
  /** Texto a la izquierda del valor. */
  readonly rotulo = input('Permitido entre');

  protected readonly formato = computed(() => {
    const def = this.definicion();
    return (valor: number) => fmtVal(def, valor);
  });
  protected readonly texto = computed(() => {
    const [desde, hasta] = this.data().value;
    return `${this.formato()(desde)} – ${this.formato()(hasta)}`;
  });

  protected cambiar(value: readonly [number, number]): void {
    this.data.set({ ...this.data(), value: [value[0], value[1]] });
  }
}

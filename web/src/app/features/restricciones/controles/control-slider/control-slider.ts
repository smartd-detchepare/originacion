import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { fmtVal, limitesSlider } from '@originacion/contracts';
import { UiSlider } from '../../../../shared/ui/slider/ui-slider';
import type { DataSlider, DefinicionSlider } from '../tipos';

/** Control `slider`: un valor dentro de una escala (renta mínima, días de vigencia, etc.). */
@Component({
  selector: 'app-control-slider',
  imports: [UiSlider],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-slider.html',
  host: { class: 'block' },
})
export class ControlSlider {
  readonly definicion = input.required<DefinicionSlider>();
  readonly data = model.required<DataSlider>();
  readonly deshabilitado = input(false);

  /** Límites efectivos de la barra: los de la data o, si faltan, los de la definición. */
  protected readonly limites = computed(() => limitesSlider({ definicion: this.definicion(), data: this.data() }));

  protected readonly formato = computed(() => {
    const def = this.definicion();
    return (valor: number) => fmtVal(def, valor);
  });
  protected readonly texto = computed(() => this.formato()(this.data().value));
  protected readonly dir = computed(() => (this.definicion().dir === 'right' ? 'right' : 'left'));

  protected cambiar(value: number): void {
    this.data.set({ ...this.data(), value });
  }
}

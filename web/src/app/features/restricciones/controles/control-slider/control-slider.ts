import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { acotar, fmtVal, limitesSlider } from '@originacion/contracts';
import { UiSlider } from '../../../../shared/ui/slider/ui-slider';
import { EditorLimites, type ExtremosBarra } from '../editor-limites/editor-limites';
import type { DataSlider, DefinicionSlider } from '../tipos';

/** Control `slider`: un valor dentro de una escala (renta mínima, días de vigencia, etc.). */
@Component({
  selector: 'app-control-slider',
  imports: [UiSlider, EditorLimites],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-slider.html',
  host: { class: 'block' },
})
export class ControlSlider {
  readonly definicion = input.required<DefinicionSlider>();
  readonly data = model.required<DataSlider>();
  readonly deshabilitado = input(false);
  /** Muestra «Editar límites» (solo el Admin). */
  readonly editarLimites = input(false);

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

  /** Límites nuevos: si el valor queda fuera, se lleva al límite más cercano en la misma emisión. */
  protected cambiarLimites({ min, max }: ExtremosBarra): void {
    const data = this.data();
    const value = acotar(data.value, { min, max, step: this.limites().step });
    // Los límites de la definición no se guardan en la data: así el ítem no figura como cambiado.
    const resto: DataSlider = { ...data };
    delete resto.min;
    delete resto.max;
    const { min: minDef, max: maxDef } = this.definicion();
    this.data.set({ ...resto, value, ...(min === minDef ? {} : { min }), ...(max === maxDef ? {} : { max }) });
  }
}

import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { porcentaje } from './ui-slider';

/** Deslizador de rango (`sliderHTML` con `dual`). Los dos valores nunca se cruzan: lo <= hi. */
@Component({
  selector: 'ui-slider-doble',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-slider-doble.html',
  styleUrl: './ui-slider-doble.scss',
})
export class UiSliderDoble {
  readonly valor = model<readonly [number, number]>([0, 0]);
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly paso = input(1);
  readonly formato = input<(valor: number) => string>((v) => String(v));
  readonly etiquetaMin = input('Valor mínimo');
  readonly etiquetaMax = input('Valor máximo');
  readonly deshabilitado = input(false);

  protected readonly relleno = computed(() => {
    const [lo, hi] = this.valor();
    const desde = porcentaje(lo, this.min(), this.max());
    return { left: desde, width: porcentaje(hi, this.min(), this.max()) - desde };
  });

  /**
   * Con lo = hi en la mitad alta de la escala, el pulgar "lo" va encima: el "hi" ya no puede subir y taparía al "lo"
   * (que es el único que puede bajar). En la mitad baja manda el "hi".
   */
  protected readonly loArriba = computed(() => {
    const [lo, hi] = this.valor();
    return lo >= hi && lo > (this.min() + this.max()) / 2;
  });

  protected cambiarMin(evento: Event): void {
    const el = evento.target as HTMLInputElement;
    const hi = this.valor()[1];
    const lo = Math.min(Number(el.value), hi);
    el.value = String(lo);
    this.valor.set([lo, hi]);
  }

  protected cambiarMax(evento: Event): void {
    const el = evento.target as HTMLInputElement;
    const lo = this.valor()[0];
    const hi = Math.max(Number(el.value), lo);
    el.value = String(hi);
    this.valor.set([lo, hi]);
  }
}

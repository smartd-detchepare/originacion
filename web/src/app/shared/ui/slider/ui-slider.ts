import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

export type DireccionRelleno = 'left' | 'right';

/** Porcentaje (0 a 100) de `valor` dentro de la escala min/max. */
export function porcentaje(valor: number, min: number, max: number): number {
  return max > min ? ((valor - min) / (max - min)) * 100 : 0;
}

/** Deslizador simple (`sliderHTML` y `paintSliders` del prototipo). `dir` define hacia dónde se rellena. */
@Component({
  selector: 'ui-slider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-slider.html',
  styleUrl: './ui-slider.scss',
})
export class UiSlider {
  readonly valor = model(0);
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly paso = input(1);
  readonly dir = input<DireccionRelleno>('left');
  /** Formato de los extremos de la escala y del texto leído por el lector de pantalla. */
  readonly formato = input<(valor: number) => string>((v) => String(v));
  readonly etiqueta = input<string | null>(null);
  readonly deshabilitado = input(false);

  protected readonly relleno = computed(() => {
    const pct = porcentaje(this.valor(), this.min(), this.max());
    return this.dir() === 'right' ? { left: pct, width: 100 - pct } : { left: 0, width: pct };
  });

  protected cambiar(evento: Event): void {
    this.valor.set(Number((evento.target as HTMLInputElement).value));
  }
}

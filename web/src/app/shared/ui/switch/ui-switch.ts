import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export type TamanoSwitch = 'sm' | 'md' | 'lg';

/** Interruptor (`.switch` del prototipo). Checkbox nativo con role="switch": alterna con clic y con Espacio. */
@Component({
  selector: 'ui-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-switch.html',
  styleUrl: './ui-switch.scss',
  host: { class: 'inline-flex flex-none' },
})
export class UiSwitch {
  readonly activo = model(false);
  readonly tamano = input<TamanoSwitch>('md');
  /** Nombre accesible del control. */
  readonly etiqueta = input<string | null>(null);
  /** Id del elemento que describe el control (aria-describedby). */
  readonly descritoPor = input<string | null>(null);
  readonly deshabilitado = input(false);

  protected alternar(evento: Event): void {
    this.activo.set((evento.target as HTMLInputElement).checked);
  }
}

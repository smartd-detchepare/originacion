import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface OpcionSegmentada {
  valor: string;
  etiqueta: string;
  /** Número opcional que se muestra junto a la etiqueta (por ejemplo, el conteo del estado). */
  contador?: number;
}

/** Control segmentado (`.segctl` del prototipo): grupo de radios con botones. */
@Component({
  selector: 'ui-segmented',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-segmented.html',
  styleUrl: './ui-segmented.scss',
})
export class UiSegmented {
  readonly opciones = input.required<readonly OpcionSegmentada[]>();
  readonly valor = model('');
  /** Nombre accesible del grupo. */
  readonly etiqueta = input<string | null>(null);
  /** `sino` es la variante `.yesno` del prototipo (opción elegida en color de acento). */
  readonly variante = input<'normal' | 'sino'>('normal');
  readonly deshabilitado = input(false);
}

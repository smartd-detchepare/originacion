import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { OpcionSegmentada, UiSegmented } from '../segmented/ui-segmented';

const OPCIONES: readonly OpcionSegmentada[] = [
  { valor: '1', etiqueta: 'Sí' },
  { valor: '0', etiqueta: 'No' },
];

/** Selector Sí/No (`yesNoHTML` del prototipo). */
@Component({
  selector: 'ui-si-no',
  imports: [UiSegmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-segmented
    variante="sino"
    [opciones]="opciones"
    [valor]="valor() ? '1' : '0'"
    [etiqueta]="etiqueta()"
    [deshabilitado]="deshabilitado()"
    (valorChange)="valor.set($event === '1')"
  />`,
  styles: ':host { display: inline-flex; flex: none; }',
})
export class UiSiNo {
  readonly valor = model(false);
  readonly etiqueta = input<string | null>(null);
  readonly deshabilitado = input(false);
  protected readonly opciones = OPCIONES;
}

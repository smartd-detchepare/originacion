import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type VarianteTag = 'type' | 'aplica' | 'pend' | 'missing' | 'siempre' | 'nunca' | 'nuevo' | 'vencida';

/** Etiqueta de color (`.tag` del prototipo). El texto se proyecta. */
@Component({
  selector: 'ui-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span
    class="tag"
    [class]="variante()"
    [class.tono-ok]="variante() === 'siempre'"
    [class.tono-error]="variante() === 'missing' || variante() === 'nunca'"
    [class.tono-neutro]="variante() === 'aplica' || variante() === 'vencida'"
    ><ng-content
  /></span>`,
  styleUrl: './ui-tag.scss',
  host: { class: 'inline-block' },
})
export class UiTag {
  readonly variante = input<VarianteTag>('type');
}

import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type VarianteTag = 'type' | 'aplica' | 'pend' | 'missing' | 'siempre' | 'nunca' | 'nuevo' | 'vencida';

/** Etiqueta de color (`.tag` del prototipo). El texto se proyecta. */
@Component({
  selector: 'ui-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="tag" [class]="variante()"><ng-content /></span>`,
  styleUrl: './ui-tag.scss',
})
export class UiTag {
  readonly variante = input<VarianteTag>('type');
}

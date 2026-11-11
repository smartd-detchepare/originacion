import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type TipoBanner = 'off' | 'lock' | 'remote';

/** Banner informativo (`#banner-off`, `#banner-lock` y `#banner-remote` del prototipo). El mensaje se proyecta. */
@Component({
  selector: 'ui-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-banner.html',
  styleUrl: './ui-banner.scss',
  host: { class: 'block' },
})
export class UiBanner {
  readonly tipo = input.required<TipoBanner>();
}

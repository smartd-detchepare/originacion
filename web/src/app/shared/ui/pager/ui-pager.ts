import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

/** Paginador (`.pager` del prototipo). Solo se muestra con más de una página. */
@Component({
  selector: 'ui-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-pager.html',
  styleUrl: './ui-pager.scss',
  host: { class: 'block' },
})
export class UiPager {
  /** Página actual (desde 1). */
  readonly pagina = model(1);
  readonly paginas = input.required<number>();

  protected readonly numeros = computed(() => Array.from({ length: Math.max(0, this.paginas()) }, (_, i) => i + 1));

  protected ir(pagina: number): void {
    if (pagina >= 1 && pagina <= this.paginas() && pagina !== this.pagina()) {
      this.pagina.set(pagina);
    }
  }
}

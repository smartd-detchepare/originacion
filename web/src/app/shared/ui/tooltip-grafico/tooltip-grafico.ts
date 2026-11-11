import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, Injectable, inject, input } from '@angular/core';

/**
 * Globo de los gráficos (`.chart-tt` del prototipo): un solo elemento en `body` compartido por todos los gráficos.
 * El texto se asigna como texto (no como HTML) y los saltos de línea los respeta el CSS (`white-space: pre-line`).
 */
@Injectable({ providedIn: 'root' })
export class TooltipGraficoService {
  private readonly documento = inject(DOCUMENT);
  private globo: HTMLElement | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.globo?.remove());
  }

  /** Muestra el globo centrado sobre `ancla` (sin salirse de la ventana). */
  mostrar(texto: string, ancla: HTMLElement): void {
    const globo = this.obtener();
    globo.textContent = texto;
    globo.classList.add('show');
    const ventana = this.documento.defaultView?.innerWidth ?? 0;
    const r = ancla.getBoundingClientRect();
    const ancho = globo.offsetWidth;
    globo.style.left = `${Math.min(ventana - ancho - 8, Math.max(8, r.left + r.width / 2 - ancho / 2))}px`;
    globo.style.top = `${r.top - globo.offsetHeight - 8}px`;
  }

  ocultar(): void {
    this.globo?.classList.remove('show');
  }

  private obtener(): HTMLElement {
    if (!this.globo) {
      const globo = this.documento.createElement('div');
      globo.className = 'chart-tt';
      globo.setAttribute('role', 'tooltip');
      this.documento.body.appendChild(globo);
      this.globo = globo;
    }
    return this.globo;
  }
}

/** Muestra el tooltip de los gráficos al pasar el mouse por el elemento: `<i [uiTt]="'texto\nsegunda línea'">`. */
@Directive({
  selector: '[uiTt]',
  host: {
    '(mouseenter)': 'mostrar()',
    '(mouseleave)': 'ocultar()',
    '(focus)': 'mostrar()',
    '(blur)': 'ocultar()',
  },
})
export class UiTooltipGrafico {
  private readonly servicio = inject(TooltipGraficoService);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Texto del globo; `\n` separa líneas. */
  readonly uiTt = input.required<string>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.servicio.ocultar());
  }

  protected mostrar(): void {
    this.servicio.mostrar(this.uiTt(), this.el.nativeElement);
  }

  protected ocultar(): void {
    this.servicio.ocultar();
  }
}

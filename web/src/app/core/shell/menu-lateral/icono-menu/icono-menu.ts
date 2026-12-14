import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Ícono del botón de colapsar el menú: 4 barras como el símbolo del logo BICE (alto de barra = espacio entre barras).
 * Al colapsar las barras se encogen en escalonado y se dibuja un chevron hacia la derecha; al expandir, al revés.
 * Solo anima cuando `colapsado` cambia: al cargar se ve directo el estado guardado.
 */
@Component({
  selector: 'app-icono-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.colapsado]': 'colapsado()' },
  template: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect class="barra" style="--i: 0" x="3" y="3.25" width="18" height="2.5" fill="currentColor" />
    <rect class="barra" style="--i: 1" x="3" y="8.25" width="18" height="2.5" fill="currentColor" />
    <rect class="barra" style="--i: 2" x="3" y="13.25" width="18" height="2.5" fill="currentColor" />
    <rect class="barra" style="--i: 3" x="3" y="18.25" width="18" height="2.5" fill="currentColor" />
    <path
      class="chevron"
      d="M8.5 4.5 16 12l-7.5 7.5"
      pathLength="1"
      stroke="currentColor"
      stroke-width="3"
      stroke-linejoin="miter"
    />
  </svg>`,
  styles: `
    :host {
      display: inline-flex;
    }
    svg {
      width: 20px;
      height: 20px;
    }
    .barra {
      transform-box: fill-box;
      transform-origin: left center;
      transition:
        transform 0.2s ease,
        opacity 0.2s ease;
      transition-delay: calc(0.12s + var(--i) * 0.03s);
    }
    .chevron {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      transition: stroke-dashoffset 0.18s ease;
      transition-delay: 0s;
    }
    :host(.colapsado) .barra {
      transform: scaleX(0);
      opacity: 0;
      transition-delay: calc(var(--i) * 0.04s);
    }
    :host(.colapsado) .chevron {
      stroke-dashoffset: 0;
      transition-delay: 0.2s;
    }
    @media (prefers-reduced-motion: reduce) {
      .barra,
      .chevron {
        transition: none;
      }
    }
  `,
})
export class IconoMenu {
  /** `true`: menú colapsado (se ve el chevron); `false`: expandido (se ven las 4 barras). */
  readonly colapsado = input<boolean>(false);
}

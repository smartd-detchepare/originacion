import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { VistaId } from './views';

/** Ícono de cada vista: el mismo en el menú lateral, en el título del header y en la franja de indicadores. */
@Component({
  selector: 'app-icono-vista',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    @switch (vista()) {
      @case ('restricciones') {
        <circle cx="12" cy="12" r="9" />
        <path d="M5.6 5.6l12.8 12.8" />
      }
      @case ('novedades') {
        <path d="M3 12h4l3 8 4-16 3 8h4" />
      }
      @case ('excepciones') {
        <circle cx="9" cy="8" r="4" />
        <path d="M2 21a7 7 0 0 1 14 0" />
        <path d="M16 11l2 2 4-4" />
      }
      @case ('parametros') {
        <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
        <circle cx="16" cy="6" r="2" />
        <circle cx="10" cy="12" r="2" />
        <circle cx="18" cy="18" r="2" />
      }
      @case ('monitoreo') {
        <path d="M3 3v18h18" />
        <path d="m7 14 4-4 3 3 5-6" />
      }
      @case ('variables') {
        <path d="M4 5c0-1.1 3.6-2 8-2s8 .9 8 2-3.6 2-8 2-8-.9-8-2z" />
        <path d="M4 5v6c0 1.1 3.6 2 8 2s8-.9 8-2V5" />
        <path d="M4 11v6c0 1.1 3.6 2 8 2s8-.9 8-2v-6" />
      }
      @case ('usuarios') {
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
        <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4c2 .7 3.5 2.6 3.5 5.6" />
      }
    }
  </svg>`,
  host: { class: 'icono-vista' },
})
export class IconoVista {
  readonly vista = input.required<VistaId>();
}

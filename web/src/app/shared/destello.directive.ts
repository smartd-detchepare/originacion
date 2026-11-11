import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/**
 * Hace destellar el elemento cada vez que cambia `appDestello` (un contador que sube cuando otro analista actualiza el
 * ítem): pone la clase global `flash` (ver `styles/_destello.scss`) y la quita al terminar la animación. El valor
 * inicial no destella: el elemento nace con el contador que ya tenía el ítem.
 */
@Directive({
  selector: '[appDestello]',
  host: { '(animationend)': 'terminar($event)' },
})
export class Destello {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly appDestello = input(0);
  private visto: number | null = null;

  constructor() {
    effect(() => {
      const contador = this.appDestello();
      if (this.visto !== null && contador !== this.visto) {
        // Quitar y volver a poner la clase (con un reflujo en medio) reinicia la animación si ya estaba corriendo.
        this.el.classList.remove('flash');
        void this.el.offsetWidth;
        this.el.classList.add('flash');
      }
      this.visto = contador;
    });
  }

  protected terminar(evento: AnimationEvent): void {
    // Los controles internos (p. ej. un slider) también animan: solo cuenta el destello.
    if (evento.animationName.startsWith('destello')) {
      this.el.classList.remove('flash');
    }
  }
}

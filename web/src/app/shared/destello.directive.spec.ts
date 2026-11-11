import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Destello } from './destello.directive';

@Component({
  selector: 'app-prueba-destello',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Destello],
  template: `<article class="card" [appDestello]="contador()"></article>`,
})
class PruebaDestello {
  readonly contador = signal(0);
}

describe('Destello', () => {
  async function crear(inicial = 0) {
    const fixture = TestBed.createComponent(PruebaDestello);
    fixture.componentInstance.contador.set(inicial);
    await fixture.whenStable();
    const tarjeta = (fixture.nativeElement as HTMLElement).querySelector('article') as HTMLElement;
    return { fixture, tarjeta };
  }

  it('no destella al crearse, aunque el ítem ya tenga actualizaciones', async () => {
    const { tarjeta } = await crear(3);
    expect(tarjeta.classList.contains('flash')).toBe(false);
  });

  it('destella cuando sube el contador y quita la clase al terminar la animación', async () => {
    const { fixture, tarjeta } = await crear();
    fixture.componentInstance.contador.set(1);
    await fixture.whenStable();
    expect(tarjeta.classList.contains('flash')).toBe(true);

    // Una animación interna de otro elemento no la quita
    tarjeta.dispatchEvent(Object.assign(new Event('animationend'), { animationName: 'otra' }));
    expect(tarjeta.classList.contains('flash')).toBe(true);
    tarjeta.dispatchEvent(Object.assign(new Event('animationend'), { animationName: 'destello-tarjeta' }));
    expect(tarjeta.classList.contains('flash')).toBe(false);
  });

  it('un segundo cambio vuelve a destellar', async () => {
    const { fixture, tarjeta } = await crear();
    fixture.componentInstance.contador.set(1);
    await fixture.whenStable();
    tarjeta.dispatchEvent(Object.assign(new Event('animationend'), { animationName: 'destello-tarjeta' }));
    fixture.componentInstance.contador.set(2);
    await fixture.whenStable();
    expect(tarjeta.classList.contains('flash')).toBe(true);
  });
});

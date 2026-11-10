import { TestBed } from '@angular/core/testing';
import { UiPager } from './ui-pager';

describe('UiPager', () => {
  async function crear(paginas: number, pagina = 1) {
    const fixture = TestBed.createComponent(UiPager);
    fixture.componentRef.setInput('paginas', paginas);
    fixture.componentRef.setInput('pagina', pagina);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const botones = () => Array.from(el.querySelectorAll('button'));
    const emitidas: number[] = [];
    fixture.componentInstance.pagina.subscribe((p) => emitidas.push(p));
    return { fixture, el, botones, emitidas };
  }

  it('no se muestra con una sola página', async () => {
    const { el } = await crear(1);
    expect(el.querySelector('nav')).toBeNull();
  });

  it('marca la página actual con aria-current', async () => {
    const { el } = await crear(3, 2);
    expect(el.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('2');
  });

  it('emite el número al elegir una página', async () => {
    const { botones, emitidas } = await crear(3);
    botones()
      .find((b) => b.textContent?.trim() === '3')
      ?.click();
    expect(emitidas).toEqual([3]);
  });

  it('Anterior y Siguiente avanzan y se deshabilitan en los extremos', async () => {
    const { fixture, botones, emitidas } = await crear(3);
    const anterior = () => botones().find((b) => b.textContent?.trim() === 'Anterior') as HTMLButtonElement;
    const siguiente = () => botones().find((b) => b.textContent?.trim() === 'Siguiente') as HTMLButtonElement;
    expect(anterior().disabled).toBe(true);
    siguiente().click();
    await fixture.whenStable();
    expect(emitidas).toEqual([2]);
    siguiente().click();
    await fixture.whenStable();
    expect(emitidas).toEqual([2, 3]);
    expect(siguiente().disabled).toBe(true);
    anterior().click();
    expect(emitidas).toEqual([2, 3, 2]);
  });
});

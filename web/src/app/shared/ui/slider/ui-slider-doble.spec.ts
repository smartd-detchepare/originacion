import { TestBed } from '@angular/core/testing';
import { UiSliderDoble } from './ui-slider-doble';

describe('UiSliderDoble', () => {
  async function crear(valor: readonly [number, number] = [20, 60]) {
    const fixture = TestBed.createComponent(UiSliderDoble);
    fixture.componentRef.setInput('min', 0);
    fixture.componentRef.setInput('max', 100);
    fixture.componentRef.setInput('paso', 10);
    fixture.componentRef.setInput('valor', valor);
    await fixture.whenStable();
    const lo = fixture.nativeElement.querySelector('input[data-k="lo"]') as HTMLInputElement;
    const hi = fixture.nativeElement.querySelector('input[data-k="hi"]') as HTMLInputElement;
    return { fixture, lo, hi };
  }

  function mover(el: HTMLInputElement, valor: number) {
    el.value = String(valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('muestra los valores iniciales y rellena entre los dos extremos', async () => {
    const { fixture, lo, hi } = await crear();
    expect(lo.value).toBe('20');
    expect(hi.value).toBe('60');
    const fill = fixture.nativeElement.querySelector('.fill') as HTMLElement;
    expect(fill.style.left).toBe('20%');
    expect(fill.style.width).toBe('40%');
  });

  it('el mínimo no cruza al máximo', async () => {
    const { fixture, lo } = await crear();
    mover(lo, 90);
    await fixture.whenStable();
    expect(fixture.componentInstance.valor()).toEqual([60, 60]);
    expect(lo.value).toBe('60');
  });

  it('el máximo no cruza al mínimo', async () => {
    const { fixture, hi } = await crear();
    mover(hi, 0);
    await fixture.whenStable();
    expect(fixture.componentInstance.valor()).toEqual([20, 20]);
    expect(hi.value).toBe('20');
  });

  it('acepta cambios válidos', async () => {
    const { fixture, lo, hi } = await crear();
    mover(lo, 10);
    mover(hi, 80);
    await fixture.whenStable();
    expect(fixture.componentInstance.valor()).toEqual([10, 80]);
  });

  it('muestra la escala min/max con el formato recibido', async () => {
    const { fixture } = await crear();
    fixture.componentRef.setInput('formato', (v: number) => `${v}%`);
    await fixture.whenStable();
    expect((fixture.nativeElement.querySelector('.scale') as HTMLElement).textContent).toContain('0%');
    expect((fixture.nativeElement.querySelector('.scale') as HTMLElement).textContent).toContain('100%');
  });

  it('con lo = hi en el máximo, el pulgar "lo" queda encima para poder bajarlo', async () => {
    const { fixture } = await crear([100, 100]);
    const caja = fixture.nativeElement.querySelector('.slider') as HTMLElement;
    expect(caja.classList.contains('lo-arriba')).toBe(true);
  });

  it('con lo = hi en el mínimo, manda el pulgar "hi"; con valores distintos, ninguno', async () => {
    const minimo = await crear([0, 0]);
    expect((minimo.fixture.nativeElement.querySelector('.slider') as HTMLElement).classList).not.toContain('lo-arriba');
    const normal = await crear([20, 60]);
    expect((normal.fixture.nativeElement.querySelector('.slider') as HTMLElement).classList).not.toContain('lo-arriba');
  });
});

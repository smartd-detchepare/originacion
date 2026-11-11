import { TestBed } from '@angular/core/testing';
import { UiStripChart, type CeldaStrip } from './ui-strip-chart';

describe('ui-strip-chart', () => {
  async function crear(celdas: readonly CeldaStrip[], ejeX: readonly string[] = []) {
    const fixture = TestBed.createComponent(UiStripChart);
    fixture.componentRef.setInput('celdas', celdas);
    fixture.componentRef.setInput('ejeX', ejeX);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => document.querySelectorAll('.chart-tt').forEach((g) => g.remove()));

  it('una celda por día con su estado (color e ícono) y las marcas del eje', async () => {
    const el = await crear(
      [
        { estado: 'ok', tt: 'a' },
        { estado: 'error', tt: 'b' },
        { estado: 'detenida', tt: 'c' },
        { estado: 'none', tt: 'd' },
      ],
      ['01-07', '04-07'],
    );
    const celdas = Array.from(el.querySelectorAll<HTMLElement>('.sq'));
    expect(celdas.map((c) => c.className.replace(/\s*ng-[\w-]+/g, '').trim())).toEqual([
      'sq ok',
      'sq error',
      'sq detenida',
      'sq none',
    ]);
    expect(celdas.map((c) => c.textContent?.trim())).toEqual(['✓', '!', '–', '']);
    expect(el.querySelector<HTMLElement>('.strip')?.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
    expect(Array.from(el.querySelectorAll('.xaxis span')).map((s) => s.textContent)).toEqual(['01-07', '04-07']);
  });

  it('con más de 45 días es denso y no muestra íconos', async () => {
    const el = await crear(Array.from({ length: 46 }, () => ({ estado: 'ok' as const, tt: 'x' })));
    expect(el.querySelector('.strip.dense')).not.toBeNull();
    expect(el.querySelector('.sq')?.textContent?.trim()).toBe('');
  });

  it('tooltip: muestra el texto de la celda bajo el mouse', async () => {
    const el = await crear([
      { estado: 'ok', tt: '01-07-2026 · Correcta\ndetalle uno' },
      { estado: 'none', tt: '02-07-2026\nSin ejecución' },
    ]);
    el.querySelectorAll('.sq')[1]?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(document.querySelector('.chart-tt')?.textContent).toBe('02-07-2026\nSin ejecución');
  });
});

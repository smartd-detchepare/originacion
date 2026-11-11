import { TestBed } from '@angular/core/testing';
import { UiColChart, topEje, type ColumnaGrafico } from './ui-col-chart';

const col = (valor: number, tt = `tt ${valor}`): ColumnaGrafico => ({ valor, tt });

describe('ui-col-chart', () => {
  async function crear(columnas: readonly ColumnaGrafico[], ejeX: readonly string[] = []) {
    const fixture = TestBed.createComponent(UiColChart);
    fixture.componentRef.setInput('columnas', columnas);
    fixture.componentRef.setInput('ejeX', ejeX);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  const alturas = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLElement>('.col span')).map((s) => s.style.height);

  afterEach(() => document.querySelectorAll('.chart-tt').forEach((g) => g.remove()));

  it('el tope del eje es el menor par mayor o igual al máximo (mínimo 2)', () => {
    expect(topEje([])).toBe(2);
    expect(topEje([col(0), col(1)])).toBe(2);
    expect(topEje([col(3)])).toBe(4);
    expect(topEje([col(8)])).toBe(8);
    expect(topEje([col(9)])).toBe(10);
  });

  it('dibuja una columna por punto con la altura relativa al tope y el eje Y con tope, mitad y cero', async () => {
    const el = await crear([col(0), col(2), col(4)], ['01-07', '02-07', '03-07']);
    expect(alturas(el)).toEqual(['0%', '50%', '100%']);
    expect(Array.from(el.querySelectorAll('.yaxis span')).map((s) => s.textContent)).toEqual(['4', '2', '0']);
    expect(Array.from(el.querySelectorAll('.xaxis span')).map((s) => s.textContent)).toEqual([
      '01-07',
      '02-07',
      '03-07',
    ]);
  });

  it('pasa a modo denso con más de 45 columnas', async () => {
    expect((await crear(Array.from({ length: 45 }, () => col(1)))).querySelector('.cols.dense')).toBeNull();
    expect((await crear(Array.from({ length: 46 }, () => col(1)))).querySelector('.cols.dense')).not.toBeNull();
  });

  it('tooltip: al pasar el mouse por una columna muestra su texto', async () => {
    const el = await crear([col(1, '01-07-2026\n1 cambio'), col(3, '02-07-2026 · fin de semana\n3 cambios')]);
    el.querySelectorAll('.col')[1]?.dispatchEvent(new MouseEvent('mouseenter'));
    const globo = document.querySelector('.chart-tt');
    expect(globo?.classList.contains('show')).toBe(true);
    expect(globo?.textContent).toBe('02-07-2026 · fin de semana\n3 cambios');
    el.querySelectorAll('.col')[1]?.dispatchEvent(new MouseEvent('mouseleave'));
    expect(globo?.classList.contains('show')).toBe(false);
  });
});

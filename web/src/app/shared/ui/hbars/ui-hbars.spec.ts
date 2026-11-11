import { TestBed } from '@angular/core/testing';
import { UiHbars, type FilaBarra } from './ui-hbars';

describe('ui-hbars', () => {
  async function crear(filas: readonly FilaBarra[]) {
    const fixture = TestBed.createComponent(UiHbars);
    fixture.componentRef.setInput('filas', filas);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => document.querySelectorAll('.chart-tt').forEach((g) => g.remove()));

  it('una fila por categoría: etiqueta, barra proporcional al mayor y valor', async () => {
    const el = await crear([
      { etiqueta: 'Restricciones', valor: 6, tt: 'Restricciones\n6 cambios' },
      { etiqueta: 'Novedades', valor: 3, tt: 'Novedades\n3 cambios' },
      { etiqueta: 'Parámetros', valor: 0, tt: 'Parámetros\n0 cambios' },
    ]);
    const filas = Array.from(el.querySelectorAll('.hb'));
    expect(filas.map((f) => f.querySelector('.hb-l')?.textContent?.trim())).toEqual([
      'Restricciones',
      'Novedades',
      'Parámetros',
    ]);
    expect(filas.map((f) => f.querySelector('.hb-v')?.textContent)).toEqual(['6', '3', '0']);
    expect(filas.map((f) => (f.querySelector('.hb-t span') as HTMLElement).style.width)).toEqual(['100%', '50%', '0%']);
  });

  it('con todo en cero no divide por cero; con avatar antepone las iniciales', async () => {
    const el = await crear([{ etiqueta: 'Ana Rojas', valor: 0, tt: 't', avatar: true }]);
    expect((el.querySelector('.hb-t span') as HTMLElement).style.width).toBe('0%');
    expect(el.querySelector('.hb-l ui-avatar')?.textContent?.trim()).toBe('AR');
  });

  it('tooltip: muestra el texto de la fila bajo el mouse', async () => {
    const el = await crear([{ etiqueta: 'Ana Rojas', valor: 1, tt: 'Ana Rojas\n1 cambio' }]);
    el.querySelector('.hb')?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(document.querySelector('.chart-tt')?.textContent).toBe('Ana Rojas\n1 cambio');
  });
});

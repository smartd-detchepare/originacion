import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SelectorColumnas } from './selector-columnas';

describe('SelectorColumnas', () => {
  async function crear(descripciones?: Record<string, string>) {
    const fixture = TestBed.createComponent(SelectorColumnas);
    fixture.componentRef.setInput('codigos', ['A_1', 'B_2']);
    fixture.componentRef.setInput('elegidas', signal<readonly string[]>(['A_1', 'B_2']));
    if (descripciones) fixture.componentRef.setInput('descripciones', signal(descripciones));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra la descripción bajo el título cuando viene y solo el título cuando no', async () => {
    const el = await crear({ A_1: 'Saldo castigado' });
    const filas = Array.from(el.querySelectorAll('li'));
    expect(filas[0]?.querySelector('.font-bold')?.textContent).toBe('A_1');
    expect(filas[0]?.querySelector('.descripcion')?.textContent).toBe('Saldo castigado');
    expect(filas[1]?.querySelector('.font-bold')?.textContent).toBe('B_2');
    expect(filas[1]?.querySelector('.descripcion')).toBeNull();
  });

  it('sin descripciones muestra solo los títulos y el label sigue envolviendo la casilla', async () => {
    const el = await crear();
    expect(el.querySelectorAll('.descripcion')).toHaveLength(0);
    expect(el.querySelectorAll('li label input[type="checkbox"]')).toHaveLength(2);
  });
});

import { TestBed } from '@angular/core/testing';
import { UiInfoPop } from './ui-info-pop';

describe('UiInfoPop', () => {
  async function crear() {
    const fixture = TestBed.createComponent(UiInfoPop);
    fixture.componentRef.setInput('filas', [
      { etiqueta: 'Campo en base de datos', valor: ['risk-start'] },
      { etiqueta: 'Tipo de control', valor: 'Fecha' },
      { etiqueta: 'Vacía', valor: '' },
    ]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, boton: el.querySelector('button') as HTMLButtonElement };
  }

  it('describe el botón con el tooltip y omite filas sin valor', async () => {
    const { el, boton } = await crear();
    const tip = el.querySelector('[role="tooltip"]') as HTMLElement;
    expect(boton.getAttribute('aria-describedby')).toBe(tip.id);
    expect(el.querySelectorAll('dt').length).toBe(2);
    expect(el.querySelector('code')?.textContent).toBe('risk-start');
  });

  it('se abre con el foco y se cierra con Esc', async () => {
    const { fixture, el, boton } = await crear();
    boton.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await fixture.whenStable();
    expect(el.querySelector('.finfo')?.classList.contains('abierto')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(el.querySelector('.finfo')?.classList.contains('abierto')).toBe(false);
  });

  describe('códigos con `activos`', () => {
    async function conActivos(activos?: readonly string[]) {
      const fixture = TestBed.createComponent(UiInfoPop);
      fixture.componentRef.setInput('filas', [
        { etiqueta: 'Campos en base de datos', valor: ['A', 'B', 'C'], activos },
      ]);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      return Array.from(el.querySelectorAll('code'));
    }

    it('marca las activas y atenúa las apagadas, con texto para lectores de pantalla', async () => {
      const codigos = await conActivos(['A', 'C']);
      expect(codigos.map((c) => [c.classList.contains('activo'), c.classList.contains('apagado')])).toEqual([
        [true, false],
        [false, true],
        [true, false],
      ]);
      expect(codigos.map((c) => c.querySelector('.sr-only')?.textContent?.trim())).toEqual([
        '(activa)',
        '(apagada)',
        '(activa)',
      ]);
      expect(codigos.map((c) => c.firstChild?.textContent)).toEqual(['A', 'B', 'C']);
    });

    it('sin `activos` los códigos se ven como antes', async () => {
      const codigos = await conActivos();
      expect(codigos.every((c) => !c.classList.contains('activo') && !c.classList.contains('apagado'))).toBe(true);
      expect(codigos.map((c) => c.textContent)).toEqual(['A', 'B', 'C']);
      expect(codigos.some((c) => c.querySelector('.sr-only'))).toBe(false);
    });
  });
});

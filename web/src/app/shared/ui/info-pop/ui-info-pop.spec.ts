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
});

import { TestBed } from '@angular/core/testing';
import { textoVisible } from '../../texto-prueba';
import { UiAvisoRemoto } from './ui-aviso-remoto';

describe('UiAvisoRemoto', () => {
  async function crear(variante: 'nota' | 'chip', deshabilitado = false) {
    const fixture = TestBed.createComponent(UiAvisoRemoto);
    fixture.componentRef.setInput('variante', variante);
    fixture.componentRef.setInput('porNombre', 'Luis Pérez');
    fixture.componentRef.setInput('version', 7);
    fixture.componentRef.setInput('texto', 'Renta mínima: $2.800.000');
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    await fixture.whenStable();
    const usados: number[] = [];
    fixture.componentInstance.usar.subscribe(() => usados.push(1));
    return { el: fixture.nativeElement as HTMLElement, usados };
  }

  it('la nota dice quién guardó, qué versión y qué valor, y "Usar la suya" emite', async () => {
    const { el, usados } = await crear('nota');
    expect(textoVisible(el.querySelector('.remote-msg'))).toContain(
      'Luis Pérez guardó este campo (v7) mientras lo editabas: Renta mínima: $2.800.000',
    );
    el.querySelector<HTMLButtonElement>('button')?.click();
    expect(usados).toHaveLength(1);
  });

  it('el chip (fila de novedades) muestra "⚠ nombre" con el detalle en el título y el mismo botón', async () => {
    const { el, usados } = await crear('chip');
    const chip = el.querySelector('.warn-ico');
    expect(chip?.textContent?.trim()).toBe('⚠ Luis Pérez');
    expect(chip?.getAttribute('title')).toBe('Luis Pérez guardó v7: Renta mínima: $2.800.000');
    el.querySelector<HTMLButtonElement>('button')?.click();
    expect(usados).toHaveLength(1);
  });

  it('deshabilitado (Lector) no permite usarla', async () => {
    const { el } = await crear('nota', true);
    expect(el.querySelector<HTMLButtonElement>('button')?.disabled).toBe(true);
  });
});

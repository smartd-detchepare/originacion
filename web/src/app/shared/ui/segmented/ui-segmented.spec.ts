import { TestBed } from '@angular/core/testing';
import { UiSiNo } from '../si-no/ui-si-no';
import { UiSegmented } from './ui-segmented';

describe('UiSegmented y UiSiNo', () => {
  it('marca la opción elegida con role=radio y aria-checked', async () => {
    const fixture = TestBed.createComponent(UiSegmented);
    fixture.componentRef.setInput('opciones', [
      { valor: 'a', etiqueta: 'Uno', contador: 2 },
      { valor: 'b', etiqueta: 'Dos' },
    ]);
    fixture.componentRef.setInput('valor', 'a');
    await fixture.whenStable();
    const botones = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    expect(botones.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    botones.at(1)?.click();
    expect(fixture.componentInstance.valor()).toBe('b');
  });

  it('tabindex móvil y flechas del teclado mueven la selección y el foco', async () => {
    const fixture = TestBed.createComponent(UiSegmented);
    fixture.componentRef.setInput('opciones', [
      { valor: 'a', etiqueta: 'Uno' },
      { valor: 'b', etiqueta: 'Dos' },
      { valor: 'c', etiqueta: 'Tres' },
    ]);
    fixture.componentRef.setInput('valor', 'a');
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const grupo = (fixture.nativeElement as HTMLElement).querySelector('[role="radiogroup"]') as HTMLElement;
    const botones = () => Array.from(grupo.querySelectorAll('button'));
    const tecla = (key: string) => {
      botones()
        .find((b) => b.tabIndex === 0)
        ?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      return fixture.whenStable();
    };
    expect(botones().map((b) => b.tabIndex)).toEqual([0, -1, -1]);

    await tecla('ArrowRight');
    expect(fixture.componentInstance.valor()).toBe('b');
    expect(botones().map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
    expect(document.activeElement).toBe(botones()[1]);

    await tecla('ArrowLeft');
    await tecla('ArrowLeft');
    expect(fixture.componentInstance.valor()).toBe('c');
    await tecla('Home');
    expect(fixture.componentInstance.valor()).toBe('a');
    await tecla('End');
    expect(fixture.componentInstance.valor()).toBe('c');
    fixture.nativeElement.remove();
  });

  it('sin opción elegida, la primera es la que entra en el orden de tabulación', async () => {
    const fixture = TestBed.createComponent(UiSegmented);
    fixture.componentRef.setInput('opciones', [
      { valor: 'a', etiqueta: 'Uno' },
      { valor: 'b', etiqueta: 'Dos' },
    ]);
    fixture.componentRef.setInput('valor', '');
    await fixture.whenStable();
    const botones = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    expect(botones.map((b) => b.tabIndex)).toEqual([0, -1]);
  });

  it('UiSiNo alterna el valor booleano', async () => {
    const fixture = TestBed.createComponent(UiSiNo);
    await fixture.whenStable();
    const botones = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    expect(botones.map((b) => b.textContent?.trim())).toEqual(['Sí', 'No']);
    botones.at(0)?.click();
    expect(fixture.componentInstance.valor()).toBe(true);
    await fixture.whenStable();
    expect(botones.at(0)?.getAttribute('aria-checked')).toBe('true');
    botones.at(1)?.click();
    expect(fixture.componentInstance.valor()).toBe(false);
  });
});

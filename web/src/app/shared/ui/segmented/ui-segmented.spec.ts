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

import { TestBed } from '@angular/core/testing';
import { UiAvatar } from './avatar/ui-avatar';
import { UiBanner } from './banner/ui-banner';
import { UiEmpty } from './empty/ui-empty';
import { UiKpi } from './kpi/ui-kpi';
import { UiSavebar } from './savebar/ui-savebar';
import { UiSelect } from './select/ui-select';
import { UiTag } from './tag/ui-tag';

describe('Componentes de presentación', () => {
  it('ui-avatar muestra las iniciales', async () => {
    const fixture = TestBed.createComponent(UiAvatar);
    fixture.componentRef.setInput('nombre', 'Paula Soto Rojas');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('PS');
  });

  it('ui-tag aplica la variante', async () => {
    const fixture = TestBed.createComponent(UiTag);
    fixture.componentRef.setInput('variante', 'pend');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.tag.pend')).not.toBeNull();
  });

  it('ui-banner lock es un role=status', async () => {
    const fixture = TestBed.createComponent(UiBanner);
    fixture.componentRef.setInput('tipo', 'lock');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.banner.lock[role="status"]')).not.toBeNull();
  });

  it('ui-kpi muestra la barra solo con progreso', async () => {
    const fixture = TestBed.createComponent(UiKpi);
    fixture.componentRef.setInput('etiqueta', 'Restricciones activas');
    fixture.componentRef.setInput('valor', 7);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.kpi-bar')).toBeNull();
    fixture.componentRef.setInput('progreso', 40);
    await fixture.whenStable();
    expect(el.querySelector('.kpi-bar')).not.toBeNull();
  });

  it('ui-savebar emite descartar y guardar, y pluraliza el texto', async () => {
    const fixture = TestBed.createComponent(UiSavebar);
    fixture.componentRef.setInput('total', 1);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('strong')?.textContent).toBe('1 cambio sin guardar');
    const emitidos: string[] = [];
    fixture.componentInstance.descartar.subscribe(() => emitidos.push('descartar'));
    fixture.componentInstance.guardar.subscribe(() => emitidos.push('guardar'));
    el.querySelectorAll('button').forEach((b) => b.click());
    expect(emitidos).toEqual(['descartar', 'guardar']);
  });

  it('ui-empty emite la acción', async () => {
    const fixture = TestBed.createComponent(UiEmpty);
    fixture.componentRef.setInput('accion', 'Limpiar filtros');
    await fixture.whenStable();
    let n = 0;
    fixture.componentInstance.accionar.subscribe(() => n++);
    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    expect(n).toBe(1);
  });

  it('ui-select conserva el tipo numérico del valor', async () => {
    const fixture = TestBed.createComponent<UiSelect<number>>(UiSelect);
    fixture.componentRef.setInput('opciones', [
      { valor: 1, etiqueta: 'Último mes' },
      { valor: 3, etiqueta: 'Últimos 3 meses' },
    ]);
    fixture.componentRef.setInput('valor', 1);
    await fixture.whenStable();
    const select = (fixture.nativeElement as HTMLElement).querySelector('select') as HTMLSelectElement;
    select.value = '1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(fixture.componentInstance.valor()).toBe(3);
  });
});

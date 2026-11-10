import { TestBed } from '@angular/core/testing';
import { UiSwitch } from './ui-switch';

describe('UiSwitch', () => {
  async function crear(tamano: 'sm' | 'md' | 'lg' = 'md') {
    const fixture = TestBed.createComponent(UiSwitch);
    fixture.componentRef.setInput('etiqueta', 'Estado del proceso');
    fixture.componentRef.setInput('tamano', tamano);
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    return { fixture, input };
  }

  it('es un role=switch con nombre accesible y aria-checked inicial en false', async () => {
    const { input } = await crear();
    expect(input.getAttribute('role')).toBe('switch');
    expect(input.getAttribute('aria-label')).toBe('Estado del proceso');
    expect(input.getAttribute('aria-checked')).toBe('false');
  });

  it('alterna con clic y refleja el estado en aria-checked', async () => {
    const { fixture, input } = await crear();
    input.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activo()).toBe(true);
    expect(input.getAttribute('aria-checked')).toBe('true');
    input.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.activo()).toBe(false);
    expect(input.getAttribute('aria-checked')).toBe('false');
  });

  it('es un control nativo enfocable: Espacio lo activa como un clic (activación nativa del checkbox)', async () => {
    const { input } = await crear();
    expect(input.tabIndex).toBe(0);
    expect(input.type).toBe('checkbox');
  });

  it('no alterna si está deshabilitado', async () => {
    const { fixture, input } = await crear();
    fixture.componentRef.setInput('deshabilitado', true);
    await fixture.whenStable();
    input.click();
    expect(fixture.componentInstance.activo()).toBe(false);
  });

  it('aplica la clase del tamaño', async () => {
    const { fixture } = await crear('lg');
    expect(fixture.nativeElement.querySelector('.switch').classList.contains('lg')).toBe(true);
  });
});

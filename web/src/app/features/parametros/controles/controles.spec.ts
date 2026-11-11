import { TestBed } from '@angular/core/testing';
import { lockText } from '@originacion/contracts';
import { textoVisible } from '../../../shared/texto-prueba';
import type { DataRange } from '../../restricciones/controles/tipos';
import { JUE_02_00, MIE_10_00, MIE_23_30 } from '../parametros.testing';
import { ControlFecha } from './control-fecha/control-fecha';
import { ControlHoras } from './control-horas/control-horas';
import { ControlLockwin } from './control-lockwin/control-lockwin';
import type { DataFecha, DataLockwin } from './tipos';

describe('ControlFecha', () => {
  async function crear(data: DataFecha, deshabilitado = false) {
    const fixture = TestBed.createComponent(ControlFecha);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('hoy', '2026-07-15');
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    await fixture.whenStable();
    const emitidos: DataFecha[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    return { fixture, el: fixture.nativeElement as HTMLElement, emitidos };
  }
  const campo = (el: HTMLElement) => el.querySelector('input[type="date"]') as HTMLInputElement;
  const etiqueta = (el: HTMLElement) => el.querySelector('.tag');

  it('con fecha de hoy o posterior: "Vigente: hoy se ejecuta FULL"', async () => {
    const posterior = await crear({ value: '2026-07-20' });
    expect(campo(posterior.el).value).toBe('2026-07-20');
    expect(etiqueta(posterior.el)?.textContent?.trim()).toBe('Vigente: hoy se ejecuta FULL');
    expect(etiqueta(posterior.el)?.classList.contains('pend')).toBe(true);
    const hoy = await crear({ value: '2026-07-15' });
    expect(etiqueta(hoy.el)?.textContent?.trim()).toBe('Vigente: hoy se ejecuta FULL');
  });

  it('con fecha pasada o sin fecha: "Vencida: se usan novedades"', async () => {
    const pasada = await crear({ value: '2026-07-14' });
    expect(etiqueta(pasada.el)?.textContent?.trim()).toBe('Vencida: se usan novedades');
    expect(etiqueta(pasada.el)?.classList.contains('aplica')).toBe(true);
    const sin = await crear({ value: null });
    expect(campo(sin.el).value).toBe('');
    expect(etiqueta(sin.el)?.textContent?.trim()).toBe('Vencida: se usan novedades');
  });

  it('emite la fecha elegida (o null al borrarla) y la etiqueta se actualiza', async () => {
    const { fixture, el, emitidos } = await crear({ value: '2026-07-10' });
    campo(el).value = '2026-08-01';
    campo(el).dispatchEvent(new Event('change', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ value: '2026-08-01' });
    await fixture.whenStable();
    expect(etiqueta(el)?.textContent?.trim()).toBe('Vigente: hoy se ejecuta FULL');
    campo(el).value = '';
    campo(el).dispatchEvent(new Event('change', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ value: null });
  });

  it('deshabilitado: el campo no se puede usar', async () => {
    const { el } = await crear({ value: '2026-07-20' }, true);
    expect(campo(el).disabled).toBe(true);
  });
});

describe('ControlHoras', () => {
  async function crear(data: DataRange, deshabilitado = false) {
    const fixture = TestBed.createComponent(ControlHoras);
    fixture.componentRef.setInput('definicion', { fmt: 'hour', min: 0, max: 23, step: 1 });
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    await fixture.whenStable();
    const emitidos: DataRange[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    return { fixture, el: fixture.nativeElement as HTMLElement, emitidos };
  }

  it('muestra "Bloqueado entre 02:00 – 17:00" con una escala de 0 a 23 h', async () => {
    const { el } = await crear({ value: [2, 17] });
    expect(textoVisible(el.querySelector('.value-row'))).toBe('Bloqueado entre 02:00 – 17:00');
    const [min, max] = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="range"]'));
    expect([min?.min, min?.max, min?.step]).toEqual(['0', '23', '1']);
    expect(textoVisible(el.querySelector('.scale'))).toBe('00:00 23:00');
    expect(max?.value).toBe('17');
  });

  it('emite el rango nuevo sin agregar "on" y actualiza el texto', async () => {
    const { fixture, el, emitidos } = await crear({ value: [2, 17] });
    const [min] = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="range"]'));
    (min as HTMLInputElement).value = '5';
    (min as HTMLInputElement).dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ value: [5, 17] });
    await fixture.whenStable();
    expect(textoVisible(el.querySelector('.value-row'))).toBe('Bloqueado entre 05:00 – 17:00');
  });

  it('deshabilitado: los dos deslizadores no se pueden usar', async () => {
    const { el } = await crear({ value: [2, 17] }, true);
    const sliders = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="range"]'));
    expect(sliders.length).toBe(2);
    expect(sliders.every((s) => s.disabled)).toBe(true);
  });
});

describe('lockText', () => {
  it('ventana normal', () => {
    expect(lockText([9, 17])).toBe('09:00 a 17:00 · 8 h');
  });
  it('ventana que cruza medianoche', () => {
    expect(lockText([23, 4])).toBe('23:00 a 04:00 del día siguiente · 5 h');
  });
  it('sin bloqueo cuando inicio = fin', () => {
    expect(lockText([6, 6])).toBe('Sin bloqueo (misma hora de inicio y fin)');
  });
});

describe('ControlLockwin', () => {
  async function crear(data: DataLockwin, ahora = MIE_10_00, vigente: [number, number] | null = null, off = false) {
    const fixture = TestBed.createComponent(ControlLockwin);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('ahora', ahora);
    fixture.componentRef.setInput('vigente', vigente);
    fixture.componentRef.setInput('deshabilitado', off);
    await fixture.whenStable();
    const emitidos: DataLockwin[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, emitidos };
  }
  const selects = (el: HTMLElement) => Array.from(el.querySelectorAll('select'));
  const bloqueado = (el: HTMLElement) => textoVisible(el.querySelector('.value-row'));
  const ahoraTxt = (el: HTMLElement) => textoVisible(el.querySelector('.lock-now'));

  it('muestra Desde / Hasta con horas de 00:00 a 23:00 y el texto de la ventana que cruza medianoche', async () => {
    const { el } = await crear({ value: [23, 4] });
    const [desde, hasta] = selects(el);
    expect(desde?.options.length).toBe(24);
    expect(desde?.options[0]?.textContent?.trim()).toBe('00:00');
    expect(desde?.selectedOptions[0]?.textContent?.trim()).toBe('23:00');
    expect(hasta?.selectedOptions[0]?.textContent?.trim()).toBe('04:00');
    expect(textoVisible(el.querySelector('.lock-row'))).toContain('Desde');
    expect(bloqueado(el)).toBe('Bloqueado 23:00 a 04:00 del día siguiente · 5 h');
  });

  it('ventana que cruza medianoche: fuera del horario, "Próximo bloqueo"', async () => {
    const { el } = await crear({ value: [23, 4] }, MIE_10_00);
    expect(ahoraTxt(el)).toBe('Ahora: edición habilitada. Próximo bloqueo a las 23:00.');
  });

  it('ventana que cruza medianoche: bloqueado a las 23:30 y a las 02:00', async () => {
    const tarde = await crear({ value: [23, 4] }, MIE_23_30);
    expect(ahoraTxt(tarde.el)).toBe('Ahora: bloqueado hasta las 04:00.');
    const madrugada = await crear({ value: [23, 4] }, JUE_02_00);
    expect(ahoraTxt(madrugada.el)).toBe('Ahora: bloqueado hasta las 04:00.');
  });

  it('ventana normal: bloqueado dentro, habilitado fuera', async () => {
    const dentro = await crear({ value: [9, 17] }, MIE_10_00);
    expect(bloqueado(dentro.el)).toBe('Bloqueado 09:00 a 17:00 · 8 h');
    expect(ahoraTxt(dentro.el)).toBe('Ahora: bloqueado hasta las 17:00.');
    const fuera = await crear({ value: [9, 17] }, MIE_23_30);
    expect(ahoraTxt(fuera.el)).toBe('Ahora: edición habilitada. Próximo bloqueo a las 09:00.');
  });

  it('inicio = fin: sin bloqueo', async () => {
    const { el } = await crear({ value: [6, 6] });
    expect(bloqueado(el)).toBe('Bloqueado Sin bloqueo (misma hora de inicio y fin)');
    expect(ahoraTxt(el)).toBe('Ahora: edición habilitada (sin horario de bloqueo).');
  });

  it('el estado "Ahora" usa el horario guardado y el texto de la ventana lo que se edita', async () => {
    const { el } = await crear({ value: [9, 17] }, MIE_23_30, [23, 4]);
    expect(bloqueado(el)).toBe('Bloqueado 09:00 a 17:00 · 8 h');
    expect(ahoraTxt(el)).toBe('Ahora: bloqueado hasta las 04:00.');
  });

  it('emite la ventana al cambiar Desde o Hasta y actualiza el texto', async () => {
    const { fixture, el, emitidos } = await crear({ value: [23, 4] });
    const [desde, hasta] = selects(el);
    (desde as HTMLSelectElement).value = '22';
    desde?.dispatchEvent(new Event('change', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ value: [22, 4] });
    await fixture.whenStable();
    expect(bloqueado(el)).toBe('Bloqueado 22:00 a 04:00 del día siguiente · 6 h');
    (hasta as HTMLSelectElement).value = '6';
    hasta?.dispatchEvent(new Event('change', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ value: [22, 6] });
  });

  it('deshabilitado: las dos listas no se pueden usar', async () => {
    const { el } = await crear({ value: [23, 4] }, MIE_10_00, null, true);
    expect(selects(el).every((s) => s.disabled)).toBe(true);
  });
});

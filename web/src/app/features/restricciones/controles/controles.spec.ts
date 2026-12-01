import { TestBed } from '@angular/core/testing';
import { textoVisible } from '../../../shared/texto-prueba';
import { ControlFlag } from './control-flag/control-flag';
import { ControlRange } from './control-range/control-range';
import { ControlSlider } from './control-slider/control-slider';
import { ControlWindow } from './control-window/control-window';
import type { DataFlag, DataRange, DataSlider, DataWindow } from './tipos';

const texto = textoVisible;

describe('ControlWindow', () => {
  async function crear(
    buckets: number[],
    hasMonto: boolean,
    data: DataWindow,
    deshabilitado = false,
    codigos: string[] = [],
  ) {
    const fixture = TestBed.createComponent(ControlWindow);
    fixture.componentRef.setInput('definicion', { buckets, hasMonto });
    fixture.componentRef.setInput('codigos', codigos);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const emitidos: DataWindow[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    return { fixture, el, emitidos };
  }

  it('la ventana de observación está oculta: ni lista ni texto fijo', async () => {
    const varias = await crear([1, 3, 12], true, { on: true, meses: 3, monto: 0 });
    expect(varias.el.querySelector('select')).toBeNull();
    expect(texto(varias.el)).not.toContain('Ventana de observación');
    const una = await crear([1], false, { on: true, meses: 1 });
    expect(una.el.querySelector('.value')).toBeNull();
    const semanal = await crear([], false, { on: true, meses: 0 });
    expect(texto(semanal.el)).not.toContain('Corte semanal CMF');
  });

  describe('selector de columnas', () => {
    const codigos = ['C_1', 'C_2_6', 'C_7_12'];
    const casillas = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

    it('una casilla por columna, con su código, marcadas según la ventana actual', async () => {
      const { el } = await crear([1, 6, 12], true, { on: true, meses: 6, monto: 0 }, false, codigos);
      expect(texto(el)).toContain('Columnas que revisa');
      expect(casillas(el).map((c) => c.closest('label')?.textContent?.trim())).toEqual(codigos);
      expect(casillas(el).map((c) => c.checked)).toEqual([true, true, false]);
    });

    it('con `columnas` en la data, las marcadas son esas', async () => {
      const { el } = await crear([1, 6, 12], false, { on: true, meses: 12, columnas: ['C_7_12'] }, false, codigos);
      expect(casillas(el).map((c) => c.checked)).toEqual([false, false, true]);
    });

    it('desmarcar emite `columnas` completo, sin esa columna y en el orden de la regla', async () => {
      const { el, emitidos } = await crear([1, 6, 12], true, { on: true, meses: 12, monto: 0 }, false, codigos);
      const [primera] = casillas(el);
      (primera as HTMLInputElement).click();
      expect(emitidos.at(-1)).toEqual({ on: true, meses: 12, monto: 0, columnas: ['C_2_6', 'C_7_12'] });
    });

    it('marcar agrega la columna en el orden de la regla', async () => {
      const { el, emitidos } = await crear(
        [1, 6, 12],
        false,
        { on: true, meses: 6, columnas: ['C_7_12'] },
        false,
        codigos,
      );
      (casillas(el)[0] as HTMLInputElement).click();
      expect(emitidos.at(-1)).toEqual({ on: true, meses: 6, columnas: ['C_1', 'C_7_12'] });
    });

    it('la última columna marcada no se puede desmarcar', async () => {
      const { el, emitidos } = await crear(
        [1, 6, 12],
        false,
        { on: true, meses: 1, columnas: ['C_2_6'] },
        false,
        codigos,
      );
      expect(casillas(el).map((c) => c.disabled)).toEqual([false, true, false]);
      (casillas(el)[1] as HTMLInputElement).click();
      expect(emitidos).toEqual([]);
    });

    it('deshabilitado: todas las casillas', async () => {
      const { el } = await crear([1, 6, 12], false, { on: true, meses: 6 }, true, codigos);
      expect(casillas(el).every((c) => c.disabled)).toBe(true);
    });

    it('una regla de una sola columna no tiene selector', async () => {
      const { el } = await crear([1, 6], false, { on: true, meses: 6 }, false, ['C_1']);
      expect(casillas(el)).toHaveLength(0);
      expect(texto(el)).not.toContain('Columnas que revisa');
    });
  });

  it('con monto: texto "Excluye sobre" según el valor y emite el monto del slider', async () => {
    const { fixture, el, emitidos } = await crear([1, 6], true, { on: true, meses: 6, monto: 0 });
    expect(texto(el)).toContain('Monto tolerado $0 · cualquier monto excluye');
    const slider = el.querySelector('input[type="range"]') as HTMLInputElement;
    expect(slider.max).toBe('2000000');
    expect(slider.step).toBe('50000');
    slider.value = '500000';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ on: true, meses: 6, monto: 500000 });
    await fixture.whenStable();
    expect(texto(el)).toContain('Excluye sobre $500.000');
  });

  it('sin monto muestra la indicación y ningún slider', async () => {
    const { el } = await crear([3, 6], false, { on: true, meses: 6 });
    expect(texto(el)).toContain('Excluye si el indicador está marcado (= 1) en la ventana.');
    expect(el.querySelector('input[type="range"]')).toBeNull();
  });

  it('deshabilitado: el slider no se puede usar', async () => {
    const { el } = await crear([1, 6], true, { on: true, meses: 6, monto: 0 }, true);
    expect((el.querySelector('input[type="range"]') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('ControlSlider', () => {
  async function crear(definicion: Record<string, unknown>, data: DataSlider) {
    const fixture = TestBed.createComponent(ControlSlider);
    fixture.componentRef.setInput('definicion', definicion);
    fixture.componentRef.setInput('data', data);
    await fixture.whenStable();
    const emitidos: DataSlider[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    return { fixture, el: fixture.nativeElement as HTMLElement, emitidos };
  }

  it('muestra la etiqueta y el valor con su formato, y emite al mover', async () => {
    const { fixture, el, emitidos } = await crear(
      { label: 'Renta mínima', fmt: 'clp', min: 0, max: 5000000, step: 50000, dir: 'right' },
      { on: true, value: 2200000 },
    );
    expect(texto(el.querySelector('.value-row') as HTMLElement)).toBe('Renta mínima $2.200.000');
    expect(texto(el.querySelector('.scale') as HTMLElement)).toBe('$0 $5.000.000');
    expect(el.querySelector('.slider')?.getAttribute('data-dir')).toBe('right');
    const slider = el.querySelector('input[type="range"]') as HTMLInputElement;
    slider.value = '3000000';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ on: true, value: 3000000 });
    await fixture.whenStable();
    expect(el.querySelector('.value')?.textContent).toBe('$3.000.000');
  });

  it('formato numérico con unidad', async () => {
    const { el } = await crear(
      { label: 'Días de vigencia', fmt: 'num', unit: 'días', min: 0, max: 180, step: 1, dir: 'left' },
      { on: true, value: 62 },
    );
    expect(el.querySelector('.value')?.textContent).toBe('62 días');
    expect(el.querySelector('.slider')?.getAttribute('data-dir')).toBe('left');
  });
});

describe('ControlFlag', () => {
  it('muestra "Excluir cuando el valor es" con Sí/No y emite el cambio', async () => {
    const fixture = TestBed.createComponent(ControlFlag);
    fixture.componentRef.setInput('data', { on: true, value: true });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const emitidos: DataFlag[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    expect(texto(el)).toBe('Excluir cuando el valor es Sí No');
    const botones = Array.from(el.querySelectorAll('button'));
    expect(botones.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    botones[1]?.click();
    expect(emitidos.at(-1)).toEqual({ on: true, value: false });
  });

  it('deshabilitado: los botones no se pueden usar', async () => {
    const fixture = TestBed.createComponent(ControlFlag);
    fixture.componentRef.setInput('data', { on: true, value: true });
    fixture.componentRef.setInput('deshabilitado', true);
    await fixture.whenStable();
    const botones = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    expect(botones.every((b) => b.disabled)).toBe(true);
  });
});

describe('ControlRange', () => {
  async function crear(data: DataRange, rotulo?: string) {
    const fixture = TestBed.createComponent(ControlRange);
    fixture.componentRef.setInput('definicion', { fmt: 'num', unit: 'años', min: 18, max: 100, step: 1 });
    fixture.componentRef.setInput('data', data);
    if (rotulo) {
      fixture.componentRef.setInput('rotulo', rotulo);
    }
    await fixture.whenStable();
    const emitidos: DataRange[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    return { fixture, el: fixture.nativeElement as HTMLElement, emitidos };
  }

  it('muestra "Permitido entre", el rango formateado y emite al mover cada extremo sin cruzarlos', async () => {
    const { fixture, el, emitidos } = await crear({ on: true, value: [21, 75] });
    expect(texto(el.querySelector('.value-row') as HTMLElement)).toBe('Permitido entre 21 años – 75 años');
    const lo = el.querySelector('input[data-k="lo"]') as HTMLInputElement;
    const hi = el.querySelector('input[data-k="hi"]') as HTMLInputElement;
    lo.value = '30';
    lo.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ on: true, value: [30, 75] });
    hi.value = '20';
    hi.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ on: true, value: [30, 30] });
    await fixture.whenStable();
    expect(el.querySelector('.value')?.textContent).toBe('30 años – 30 años');
  });

  it('con otro rótulo ("Bloqueado entre") y data sin `on` (parámetro de horas) conserva la forma', async () => {
    const { el, emitidos } = await crear({ value: [2, 17] }, 'Bloqueado entre');
    expect(el.querySelector('.unit')?.textContent).toBe('Bloqueado entre');
    const hi = el.querySelector('input[data-k="hi"]') as HTMLInputElement;
    hi.value = '40';
    hi.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ value: [2, 40] });
  });
});

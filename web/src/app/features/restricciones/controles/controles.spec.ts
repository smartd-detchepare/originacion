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

describe('ControlSlider: límites editables', () => {
  const def = { label: 'Renta mínima', fmt: 'clp', min: 0, max: 5000000, step: 50000, dir: 'right' };
  async function crear(data: DataSlider, editarLimites: boolean, deshabilitado = false) {
    const fixture = TestBed.createComponent(ControlSlider);
    fixture.componentRef.setInput('definicion', def);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('editarLimites', editarLimites);
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const emitidos: DataSlider[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    const boton = () =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Editar límites');
    const campo = (nombre: string) =>
      el.querySelector<HTMLInputElement>(
        `#${el.querySelector<HTMLLabelElement>('label')?.htmlFor.replace(/-min$/, '')}-${nombre}`,
      );
    const escribir = async (nombre: string, valor: string, confirmar = true) => {
      const c = campo(nombre) as HTMLInputElement;
      c.value = valor;
      c.dispatchEvent(new Event('input', { bubbles: true }));
      await fixture.whenStable();
      if (confirmar) c.dispatchEvent(new Event('change', { bubbles: true }));
      await fixture.whenStable();
    };
    return { fixture, el, emitidos, boton, campo, escribir };
  }

  it('sin permiso no hay botón ni campos', async () => {
    const { el, boton } = await crear({ on: true, value: 2200000 }, false);
    expect(boton()).toBeUndefined();
    expect(el.querySelector('input[type="number"]')).toBeNull();
  });

  it('con permiso el botón abre Mínimo y Máximo con su etiqueta y «Listo» los cierra', async () => {
    const { fixture, el, boton } = await crear({ on: true, value: 2200000 }, true);
    boton()?.click();
    await fixture.whenStable();
    expect(Array.from(el.querySelectorAll('label')).map((l) => l.textContent?.trim())).toEqual(['Mínimo', 'Máximo']);
    const numeros = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    expect(numeros.map((n) => n.value)).toEqual(['0', '5000000']);
    expect(texto(el)).toContain('$5.000.000');
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Listo')
      ?.click();
    await fixture.whenStable();
    expect(el.querySelector('input[type="number"]')).toBeNull();
  });

  it('editar el máximo emite la data con el límite y la barra llega al nuevo tope', async () => {
    const { fixture, el, emitidos, boton, escribir } = await crear({ on: true, value: 2200000 }, true);
    boton()?.click();
    await fixture.whenStable();
    await escribir('max', '10000000');
    expect(emitidos.at(-1)).toEqual({ on: true, value: 2200000, max: 10000000 });
    expect(el.querySelector('input[type="range"]')?.getAttribute('max')).toBe('10000000');
    expect(texto(el.querySelector('.scale') as HTMLElement)).toBe('$0 $10.000.000');
  });

  it('si el valor queda fuera de los límites nuevos se ajusta al más cercano', async () => {
    const { fixture, emitidos, boton, escribir } = await crear({ on: true, value: 4000000 }, true);
    boton()?.click();
    await fixture.whenStable();
    await escribir('max', '3000000');
    expect(emitidos.at(-1)).toEqual({ on: true, value: 3000000, max: 3000000 });
    await escribir('min', '3000000');
    expect(emitidos).toHaveLength(1);
  });

  it('min ≥ max, negativo o no múltiplo del paso muestran el error bajo el campo y no emiten', async () => {
    const { fixture, el, emitidos, boton, escribir, campo } = await crear({ on: true, value: 2200000 }, true);
    boton()?.click();
    await fixture.whenStable();
    await escribir('max', '0');
    expect(texto(el)).toContain('El máximo debe ser mayor que el mínimo');
    const max = campo('max') as HTMLInputElement;
    const msg = el.querySelector<HTMLElement>('#' + max.getAttribute('aria-describedby'));
    expect(msg?.textContent).toContain('El máximo debe ser mayor que el mínimo');
    await escribir('min', '-50000');
    expect(texto(el)).toContain('El mínimo no puede ser negativo');
    await escribir('min', '10000');
    expect(texto(el)).toContain('El mínimo debe ser múltiplo de 50000');
    expect(emitidos).toHaveLength(0);
  });

  it('escribir el máximo carácter por carácter no emite ni acota el valor con los números intermedios', async () => {
    const { fixture, el, emitidos, boton, escribir } = await crear({ on: true, value: 2200000 }, true);
    boton()?.click();
    await fixture.whenStable();
    for (const parcial of ['1', '10', '100', '1000', '10000', '100000', '1000000', '10000000']) {
      await escribir('max', parcial, false);
    }
    expect(emitidos).toHaveLength(0);
    expect(el.querySelector('.value')?.textContent).toBe('$2.200.000');
    await escribir('max', '10000000');
    expect(emitidos).toEqual([{ on: true, value: 2200000, max: 10000000 }]);
  });

  it('un valor inválido se descarta al pulsar «Listo»: al reabrir se ven los límites vigentes, sin error', async () => {
    const { fixture, el, emitidos, boton, escribir } = await crear({ on: true, value: 2200000 }, true);
    boton()?.click();
    await fixture.whenStable();
    await escribir('max', '0');
    expect(texto(el)).toContain('El máximo debe ser mayor que el mínimo');
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Listo')
      ?.click();
    await fixture.whenStable();
    boton()?.click();
    await fixture.whenStable();
    const numeros = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    expect(numeros.map((n) => n.value)).toEqual(['0', '5000000']);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(emitidos).toHaveLength(0);
  });

  it('Enter confirma y emite una sola vez, aunque el campo también dispare change', async () => {
    const { fixture, emitidos, boton, campo, escribir } = await crear({ on: true, value: 2200000 }, true);
    boton()?.click();
    await fixture.whenStable();
    await escribir('max', '10000000', false);
    const max = campo('max') as HTMLInputElement;
    max.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    max.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    expect(emitidos).toEqual([{ on: true, value: 2200000, max: 10000000 }]);
  });

  it('volver a los límites de la definición quita min y max de la data', async () => {
    const { fixture, emitidos, boton, escribir } = await crear({ on: true, value: 2200000, max: 10000000 }, true);
    boton()?.click();
    await fixture.whenStable();
    await escribir('max', '5000000');
    expect(emitidos.at(-1)).toEqual({ on: true, value: 2200000 });
  });

  it('el foco pasa al campo Mínimo al abrir y vuelve al botón con «Listo»', async () => {
    const { fixture, el, boton } = await crear({ on: true, value: 2200000 }, true);
    document.body.appendChild(el);
    boton()?.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(el.querySelector('input[type="number"]'));
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Listo')
      ?.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(boton());
    el.remove();
  });

  it('deshabilitado: el botón no se puede usar', async () => {
    const { boton } = await crear({ on: true, value: 2200000 }, true, true);
    expect(boton()?.disabled).toBe(true);
  });

  it('usa los límites de la data en la barra y su texto de extremos', async () => {
    const { el } = await crear({ on: true, value: 8000000, max: 10000000 }, false);
    expect(texto(el.querySelector('.scale') as HTMLElement)).toBe('$0 $10.000.000');
  });
});

describe('ControlWindow: límites del monto', () => {
  async function crear(data: DataWindow, editarLimites: boolean) {
    const fixture = TestBed.createComponent(ControlWindow);
    fixture.componentRef.setInput('definicion', { buckets: [1, 6], hasMonto: true });
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('editarLimites', editarLimites);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const emitidos: DataWindow[] = [];
    fixture.componentInstance.data.subscribe((d) => emitidos.push(d));
    return { fixture, el, emitidos };
  }
  const abrir = async (fixture: { whenStable(): Promise<unknown> }, el: HTMLElement) => {
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Editar límites')
      ?.click();
    await fixture.whenStable();
  };

  it('sin permiso no hay botón; la barra usa 0 y 2.000.000 por defecto', async () => {
    const { el } = await crear({ on: true, meses: 6, monto: 0 }, false);
    expect(el.querySelector('button')).toBeNull();
    expect(texto(el.querySelector('.scale') as HTMLElement)).toBe('$0 $2.000.000');
  });

  it('con permiso, editar el máximo emite montoMin y montoMax y ajusta el monto', async () => {
    const { fixture, el, emitidos } = await crear({ on: true, meses: 6, monto: 1500000 }, true);
    await abrir(fixture, el);
    const max = el.querySelectorAll<HTMLInputElement>('input[type="number"]')[1] as HTMLInputElement;
    max.value = '1000000';
    max.dispatchEvent(new Event('input', { bubbles: true }));
    max.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    expect(emitidos.at(-1)).toEqual({ on: true, meses: 6, monto: 1000000, montoMax: 1000000 });
    expect(texto(el.querySelector('.scale') as HTMLElement)).toBe('$0 $1.000.000');
  });

  it('volver a 0 y 2.000.000 quita montoMin y montoMax de la data', async () => {
    const { fixture, el, emitidos } = await crear({ on: true, meses: 6, monto: 0, montoMax: 4000000 }, true);
    await abrir(fixture, el);
    const max = el.querySelectorAll<HTMLInputElement>('input[type="number"]')[1] as HTMLInputElement;
    max.value = '2000000';
    max.dispatchEvent(new Event('input', { bubbles: true }));
    max.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    expect(emitidos.at(-1)).toEqual({ on: true, meses: 6, monto: 0 });
  });

  it('usa los límites del monto de la data', async () => {
    const { el } = await crear({ on: true, meses: 6, monto: 0, montoMax: 4000000 }, false);
    expect(texto(el.querySelector('.scale') as HTMLElement)).toBe('$0 $4.000.000');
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

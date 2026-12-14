import { describe, expect, it } from 'vitest';
import type { ItemConfig } from '../dominio/item.js';
import { chipText, mesesTxt, stopTxt, valueText, type ItemTexto } from './textos.js';

const ahora = new Date('2026-06-10T12:00:00-04:00');
const v = (item: ItemTexto) => valueText(item, ahora);
const item = (
  tipo: ItemTexto['tipo'],
  nombre: string,
  definicion: ItemTexto['definicion'],
  data: ItemTexto['data'],
): ItemTexto => ({
  tipo,
  nombre,
  definicion,
  data,
});

describe('mesesTxt y stopTxt', () => {
  it('singular y plural', () => {
    expect(mesesTxt(1)).toBe('1 mes');
    expect(mesesTxt(12)).toBe('12 meses');
  });
  it('detención', () => {
    expect(stopTxt({ hasta: '2026-03-05' })).toBe('hasta el 05-03-2026');
    expect(stopTxt({ hasta: null })).toBe('indefinidamente');
  });
});

describe('valueText', () => {
  it('ítem inactivo', () => {
    expect(v(item('flag', 'X', {}, { on: false, value: true }))).toBe('Inactivo');
    expect(v(item('window', 'X', { buckets: [1] }, { on: false, meses: 1 }))).toBe('Inactivo');
  });

  it('window con buckets', () => {
    const def = { buckets: [1, 6, 12] };
    expect(v(item('window', 'Mora', def, { on: true, meses: 6 }))).toBe('Últimos 6 meses');
    expect(v(item('window', 'Mora', def, { on: true, meses: 1 }))).toBe('Últimos 1 mes');
  });

  it('window con monto', () => {
    const def = { buckets: [1, 6], hasMonto: true };
    expect(v(item('window', 'Mora', def, { on: true, meses: 6, monto: 50000 }))).toBe(
      'Últimos 6 meses, tolera hasta $50.000',
    );
    expect(v(item('window', 'Mora', def, { on: true, meses: 6, monto: 0 }))).toBe(
      'Últimos 6 meses, cualquier monto > $0',
    );
  });

  it('window sin buckets: corte semanal', () => {
    expect(v(item('window', 'Mora', { buckets: [], hasMonto: true }, { on: true, meses: 1, monto: 1000 }))).toBe(
      'Corte semanal, tolera hasta $1.000',
    );
    expect(v(item('window', 'Mora', {}, { on: true, meses: 1 }))).toBe('Corte semanal');
  });

  it('window con columnas: «N de M columnas» en vez de la ventana', () => {
    const base = {
      ...item(
        'window',
        'Mora',
        { buckets: [1, 6], hasMonto: true },
        { on: true, meses: 6, monto: 1000, columnas: ['A', 'C'] },
      ),
      codigos: ['A', 'B', 'C', 'D'],
    };
    expect(v(base)).toBe('2 de 4 columnas, tolera hasta $1.000');
    expect(v({ ...base, data: { on: true, meses: 6, columnas: ['A'] } })).toBe('1 de 4 columnas, cualquier monto > $0');
  });

  it('slider', () => {
    const def = { label: 'Renta mínima', fmt: 'clp' };
    expect(v(item('slider', 'Renta', def, { on: true, value: 450000 }))).toBe('Renta mínima: $450.000');
    expect(v(item('slider', 'Edad', { label: 'Edad mínima', fmt: 'num', unit: 'años' }, { on: true, value: 21 }))).toBe(
      'Edad mínima: 21 años',
    );
    expect(v(item('slider', 'Prob', { label: 'Máximo', fmt: 'pct' }, { on: true, value: 35 }))).toBe('Máximo: 35%');
  });

  it('slider con límites de la data distintos de la definición: agrega la barra', () => {
    const def = { label: 'Renta mínima', fmt: 'clp', min: 0, max: 5000000, step: 50000 };
    expect(v(item('slider', 'Renta', def, { on: true, value: 2200000, max: 10000000 }))).toBe(
      'Renta mínima: $2.200.000 (barra $0 – $10.000.000)',
    );
    expect(v(item('slider', 'Renta', def, { on: true, value: 2200000, min: 100000, max: 5000000 }))).toBe(
      'Renta mínima: $2.200.000 (barra $100.000 – $5.000.000)',
    );
    // Límites iguales a los de la definición: igual que sin límites.
    expect(v(item('slider', 'Renta', def, { on: true, value: 2200000, min: 0, max: 5000000 }))).toBe(
      'Renta mínima: $2.200.000',
    );
  });

  it('ventana con monto y límites del monto distintos de 0 y 2.000.000: agrega la barra', () => {
    const def = { buckets: [1, 6], hasMonto: true };
    expect(v(item('window', 'W', def, { on: true, meses: 6, monto: 100000, montoMax: 4000000 }))).toBe(
      'Últimos 6 meses, tolera hasta $100.000 (barra $0 – $4.000.000)',
    );
    expect(v(item('window', 'W', def, { on: true, meses: 6, monto: 0, montoMax: 2000000 }))).toBe(
      'Últimos 6 meses, cualquier monto > $0',
    );
  });

  it('lockwin', () => {
    expect(v(item('lockwin', 'Bloqueo', {}, { value: [23, 4] }))).toBe('23:00 a 04:00 del día siguiente · 5 h');
    expect(v(item('lockwin', 'Bloqueo', {}, { value: [5, 5] }))).toBe('Sin bloqueo (misma hora de inicio y fin)');
  });

  it('range', () => {
    expect(v(item('range', 'Edad', { fmt: 'num', unit: 'años' }, { on: true, value: [18, 75] }))).toBe(
      '18 años – 75 años',
    );
    expect(v(item('range', 'Horas', { fmt: 'hour' }, { value: [8, 20] }))).toBe('08:00 – 20:00');
    expect(v(item('range', 'Renta', { fmt: 'clp' }, { on: true, value: [300000, 5000000] }))).toBe(
      '$300.000 – $5.000.000',
    );
  });

  it('flag', () => {
    expect(v(item('flag', 'F', {}, { on: true, value: true }))).toBe('Activo');
  });

  it('flag con columnas elegidas: dice cuántas de cuántas', () => {
    const f: ItemTexto = {
      ...item('flag', 'F', {}, { on: true, value: true, columnas: ['A', 'C'] }),
      codigos: ['A', 'B', 'C', 'D'],
    };
    expect(v(f)).toBe('Activo, 2 de 4 columnas');
  });

  it('literal', () => {
    expect(v(item('literal', 'L', {}, { on: true }))).toBe('Activo');
  });

  it('rango', () => {
    expect(v(item('rango', 'R', {}, { on: true, monto: 100000, meses: 1 }))).toBe('Δ > $100.000 y ≥ 1 mes');
    expect(v(item('rango', 'R', {}, { on: true, monto: 2500000, meses: 3 }))).toBe('Δ > $2.500.000 y ≥ 3 meses');
  });

  it('date', () => {
    expect(v(item('date', 'D', {}, { value: '2026-03-05' }))).toBe('05-03-2026');
    expect(v(item('date', 'D', {}, { value: null }))).toBe('Sin fecha');
  });

  it('proceso', () => {
    expect(v(item('proceso', 'P', {}, { activo: true, hasta: null }))).toBe('Activo');
    expect(v(item('proceso', 'P', {}, { activo: false, hasta: null }))).toBe('Detenido indefinidamente');
    expect(v(item('proceso', 'P', {}, { activo: false, hasta: '2026-06-15' }))).toBe('Detenido hasta el 15-06-2026');
    expect(v(item('proceso', 'P', {}, { activo: false, hasta: '2026-06-01' }))).toBe('Activo');
  });

  it('excepciones', () => {
    const lista = [{ tipo: 'siempre' }, { tipo: 'nunca' }, { tipo: 'nunca' }];
    expect(v(item('excepciones', 'E', {}, { lista }))).toBe('3 RUT: 1 siempre a Experian, 2 nunca');
    expect(v(item('excepciones', 'E', {}, { lista: [{ tipo: 'SIEMPRE' }, { tipo: 'NUNCA' }] }))).toBe(
      '2 RUT: 1 siempre a Experian, 1 nunca',
    );
    expect(v(item('excepciones', 'E', {}, { lista: [] }))).toBe('0 RUT: 0 siempre a Experian, 0 nunca');
  });

  it('acepta un ItemConfig del contrato', () => {
    const cfg: ItemConfig = {
      id: 'r_mora',
      seccion: 'restricciones',
      grupo: null,
      nombre: 'Mora',
      codigos: [],
      orden: 1,
      version: 1,
      por: 'a@b.cl',
      porNombre: 'A',
      en: '2026-06-10T12:00:00-04:00',
      tipo: 'window',
      definicion: { buckets: [1, 6, 12], hasMonto: true },
      data: { on: true, meses: 12, monto: 0 },
    };
    expect(v(cfg)).toBe('Últimos 12 meses, cualquier monto > $0');
    expect(chipText(cfg)).toBe('Mora · 12M > $0');
  });
});

describe('chipText', () => {
  it('window con columnas', () => {
    const cfg = {
      ...item(
        'window',
        'Mora',
        { buckets: [1, 6], hasMonto: true },
        { on: true, meses: 6, monto: 500, columnas: ['A', 'B', 'C'] },
      ),
      codigos: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
    };
    expect(chipText(cfg)).toBe('Mora · 3/7 col. > $500');
  });

  it('window', () => {
    expect(chipText(item('window', 'Mora', { buckets: [1, 6] }, { on: true, meses: 6 }))).toBe('Mora · 6M');
    expect(
      chipText(item('window', 'Mora', { buckets: [1], hasMonto: true }, { on: true, meses: 1, monto: 20000 })),
    ).toBe('Mora · 1M > $20.000');
    expect(chipText(item('window', 'Cierre', { buckets: [], hasMonto: true }, { on: true, meses: 1, monto: 0 }))).toBe(
      'Cierre > $0',
    );
  });

  it('slider', () => {
    expect(chipText(item('slider', 'Renta', { fmt: 'clp', inv: '<' }, { on: true, value: 450000 }))).toBe(
      'Renta < $450.000',
    );
  });

  it('range', () => {
    expect(chipText(item('range', 'Edad', { fmt: 'num', unit: 'años' }, { on: true, value: [18, 75] }))).toBe(
      'Edad fuera de 18 años–75 años',
    );
  });

  it('flag', () => {
    expect(chipText(item('flag', 'Normalización', {}, { on: true, value: true }))).toBe('Normalización');
  });

  it('flag con columnas elegidas', () => {
    const f: ItemTexto = {
      ...item('flag', 'Normalización', {}, { on: true, value: true, columnas: ['A'] }),
      codigos: ['A', 'B'],
    };
    expect(chipText(f)).toBe('Normalización · 1/2 col.');
  });

  it('otros tipos muestran el nombre', () => {
    expect(chipText(item('literal', 'Lista negra', {}, { on: true }))).toBe('Lista negra');
    expect(chipText(item('rango', 'Variación', {}, { on: true, monto: 1, meses: 1 }))).toBe('Variación');
  });
});

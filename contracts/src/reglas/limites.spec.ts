import { describe, expect, it } from 'vitest';
import {
  acotar,
  conLimites,
  esMultiplo,
  limitesMonto,
  limitesSlider,
  mismosLimites,
  MONTO_MAX_DEFECTO,
  MONTO_PASO,
  validarLimites,
} from './limites.js';

const definicion = { min: 0, max: 5_000_000, step: 50_000 };

describe('limitesSlider', () => {
  it('sin límites en la data usa los de la definición', () => {
    expect(limitesSlider({ definicion, data: {} })).toEqual({ min: 0, max: 5_000_000, step: 50_000 });
  });
  it('los de la data mandan, uno por uno; el paso siempre es el de la definición', () => {
    expect(limitesSlider({ definicion, data: { max: 10_000_000 } })).toEqual({ min: 0, max: 10_000_000, step: 50_000 });
    expect(limitesSlider({ definicion, data: { min: 100_000, max: 1_000_000 } })).toEqual({
      min: 100_000,
      max: 1_000_000,
      step: 50_000,
    });
  });
});

describe('limitesMonto', () => {
  it('por defecto 0, 2.000.000 y paso 50.000', () => {
    expect(limitesMonto({ data: {} })).toEqual({ min: 0, max: MONTO_MAX_DEFECTO, step: MONTO_PASO });
    expect(MONTO_MAX_DEFECTO).toBe(2_000_000);
    expect(MONTO_PASO).toBe(50_000);
  });
  it('usa montoMin y montoMax de la data', () => {
    expect(limitesMonto({ data: { montoMin: 50_000, montoMax: 4_000_000 } })).toEqual({
      min: 50_000,
      max: 4_000_000,
      step: 50_000,
    });
  });
});

describe('mismosLimites, esMultiplo y acotar', () => {
  it('comparan extremos, múltiplos y llevan al límite más cercano', () => {
    expect(mismosLimites({ min: 0, max: 5, step: 1 }, { min: 0, max: 5, step: 9 })).toBe(true);
    expect(mismosLimites({ min: 0, max: 5, step: 1 }, { min: 0, max: 6, step: 1 })).toBe(false);
    expect(esMultiplo(150_000, 50_000)).toBe(true);
    expect(esMultiplo(130_000, 50_000)).toBe(false);
    const l = { min: 100, max: 500, step: 100 };
    expect(acotar(50, l)).toBe(100);
    expect(acotar(900, l)).toBe(500);
    expect(acotar(300, l)).toBe(300);
  });
});

describe('validarLimites', () => {
  const ok = { min: 0, max: 10_000_000, step: 50_000 };
  it('límites válidos no dan errores', () => {
    expect(validarLimites(ok)).toEqual([]);
  });
  it('min ≥ max se informa en el máximo', () => {
    expect(validarLimites({ ...ok, min: 500_000, max: 500_000 })).toEqual([
      { campo: 'max', mensaje: 'El máximo debe ser mayor que el mínimo' },
    ]);
    expect(validarLimites({ ...ok, min: 600_000, max: 100_000 }).map((e) => e.campo)).toEqual(['max']);
  });
  it('mínimo negativo', () => {
    expect(validarLimites({ ...ok, min: -50_000 })).toEqual([
      { campo: 'min', mensaje: 'El mínimo no puede ser negativo' },
    ]);
  });
  it('no múltiplos del paso', () => {
    expect(validarLimites({ ...ok, min: 10_000 }).map((e) => e.campo)).toEqual(['min']);
    expect(validarLimites({ ...ok, max: 120_000 }).map((e) => e.campo)).toEqual(['max']);
  });
  it('no numéricos', () => {
    expect(validarLimites({ ...ok, min: Number.NaN, max: Number.NaN }).map((e) => e.campo)).toEqual(['min', 'max']);
  });
});

describe('conLimites', () => {
  const slider = { definicion, data: { on: true, value: 4_000_000 } };
  it('slider: guarda los límites distintos de la definición y acota el valor', () => {
    expect(conLimites(slider, { min: 0, max: 3_000_000 })).toEqual({ on: true, value: 3_000_000, max: 3_000_000 });
    expect(conLimites(slider, { min: 4_500_000, max: 5_000_000 })).toEqual({
      on: true,
      value: 4_500_000,
      min: 4_500_000,
    });
  });
  it('slider: límites iguales a los de la definición no quedan en la data', () => {
    const conMax = { definicion, data: { on: true, value: 2_000_000, max: 10_000_000 } };
    expect(conLimites(conMax, { min: 0, max: 5_000_000 })).toEqual({ on: true, value: 2_000_000 });
  });
  it('monto: acota, guarda montoMin/montoMax y omite los por defecto', () => {
    const ventana = { data: { on: true, meses: 6, monto: 1_500_000 } };
    expect(conLimites(ventana, { min: 0, max: 1_000_000 })).toEqual({
      on: true,
      meses: 6,
      monto: 1_000_000,
      montoMax: 1_000_000,
    });
    expect(conLimites(ventana, { min: 100_000, max: 4_000_000 })).toEqual({
      on: true,
      meses: 6,
      monto: 1_500_000,
      montoMin: 100_000,
      montoMax: 4_000_000,
    });
    const conTope = { data: { on: true, meses: 6, monto: 0, montoMax: 4_000_000 } };
    expect(conLimites(conTope, { min: 0, max: 2_000_000 })).toEqual({ on: true, meses: 6, monto: 0 });
  });
  it('no modifica la data original', () => {
    const data = { on: true, value: 4_000_000 };
    conLimites({ definicion, data }, { min: 0, max: 3_000_000 });
    expect(data).toEqual({ on: true, value: 4_000_000 });
  });
});

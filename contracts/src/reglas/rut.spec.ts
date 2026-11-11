import { describe, expect, it } from 'vitest';
import { RutSchema, RutValidoSchema } from '../esquemas/excepciones.js';
import { fmtRut, normRut } from './rut.js';

describe('normRut', () => {
  it('acepta RUT válidos con distintos formatos', () => {
    expect(normRut('12345678-5')).toBe('12345678-5');
    expect(normRut('12.345.678-5')).toBe('12345678-5');
    expect(normRut('123456785')).toBe('12345678-5');
    expect(normRut(' 12.345.678 - 5 ')).toBe('12345678-5');
    expect(normRut('9.876.543-3')).toBe('9876543-3');
    expect(normRut('24965234-2')).toBe('24965234-2');
  });

  it('acepta guiones tipográficos', () => {
    expect(normRut('12345678‐5')).toBe('12345678-5');
    expect(normRut('12345678–5')).toBe('12345678-5');
    expect(normRut('12345678—5')).toBe('12345678-5');
  });

  it('maneja el dígito verificador K en mayúscula o minúscula', () => {
    expect(normRut('1000005-K')).toBe('1000005-K');
    expect(normRut('1.000.005-k')).toBe('1000005-K');
    expect(normRut('6-k')).toBe('6-K');
  });

  it('maneja el dígito verificador 0', () => {
    expect(normRut('1000013-0')).toBe('1000013-0');
  });

  it('quita los ceros a la izquierda', () => {
    expect(normRut('012345678-5')).toBeNull(); // el cuerpo admite hasta 8 dígitos, como el prototipo
    expect(normRut('00000006-K')).toBe('6-K');
    expect(normRut('0000-0')).toBeNull();
    expect(normRut('0-0')).toBeNull();
  });

  it('rechaza dígito verificador incorrecto', () => {
    expect(normRut('12345678-K')).toBeNull();
    expect(normRut('12345678-4')).toBeNull();
    expect(normRut('9876543-2')).toBeNull();
  });

  it('rechaza formatos inválidos', () => {
    expect(normRut('')).toBeNull();
    expect(normRut('abc')).toBeNull();
    expect(normRut('12345678')).toBeNull();
    expect(normRut('-5')).toBeNull();
    expect(normRut('123456789-5')).toBeNull();
    expect(normRut('12345678-55')).toBeNull();
    expect(normRut('12_345_678-5')).toBeNull();
  });
});

describe('fmtRut', () => {
  it('agrega puntos de miles con guion y DV', () => {
    expect(fmtRut('12345678-5')).toBe('12.345.678-5');
    expect(fmtRut('9876543-3')).toBe('9.876.543-3');
    expect(fmtRut('1000005-K')).toBe('1.000.005-K');
    expect(fmtRut('6-K')).toBe('6-K');
  });

  it('es la inversa de normRut', () => {
    expect(normRut(fmtRut('24965234-2'))).toBe('24965234-2');
  });
});

describe('RutValidoSchema', () => {
  it('exige forma normalizada y DV correcto', () => {
    expect(RutValidoSchema.safeParse('12345678-5').success).toBe(true);
    expect(RutValidoSchema.safeParse('12345678-K').success).toBe(false);
    expect(RutValidoSchema.safeParse('12.345.678-5').success).toBe(false);
  });

  it('RutSchema sigue validando solo la forma', () => {
    expect(RutSchema.safeParse('12345678-K').success).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { enmascararRut, enmascararRutsEnTexto } from './enmascarar.js';

describe('enmascararRut', () => {
  it('deja visibles solo los dígitos previos a los últimos seis y el verificador', () => {
    expect(enmascararRut('12.345.678-5')).toBe('12.***.***-5');
    expect(enmascararRut('12345678-5')).toBe('12.***.***-5');
    expect(enmascararRut('123456785')).toBe('12.***.***-5');
    expect(enmascararRut('1.234.567-k')).toBe('1.***.***-K');
    expect(enmascararRut('1234567-8')).toBe('1.***.***-8');
  });

  it('no deja dígitos del cuerpo si es corto o inválido', () => {
    expect(enmascararRut('123456-7')).toBe('***.***-7');
    expect(enmascararRut('')).toBe('***.***-*');
  });
});

describe('enmascararRutsEnTexto', () => {
  it.each([
    ['El RUT 12.345.678-5 es del cliente', 'El RUT 12.***.***-5 es del cliente'],
    ['rut 12345678-5.', 'rut 12.***.***-5.'],
    ['rut:123456785', 'rut:12.***.***-5'],
    ['12 345 678 - K y 7.654.321-0', '12.***.***-K y 7.***.***-0'],
    ['12.345.678‐5 con guion Unicode', '12.***.***-5 con guion Unicode'],
    ['RUT12.345.678-5', 'RUT12.***.***-5'],
    ['12.345.678-5x', '12.***.***-5x'],
    ['x12345678-K', 'x12.***.***-K'],
    ['RUT 12 345 678 5', 'RUT 12.***.***-5'],
    ['rut 12.345.678 K.', 'rut 12.***.***-K.'],
    ['rut 12345678 5 y 7.654.321 0', 'rut 12.***.***-5 y 7.***.***-0'],
  ])('enmascara %j', (entrada, esperado) => {
    expect(enmascararRutsEnTexto(entrada)).toBe(esperado);
  });

  it('no toca montos ni números cortos', () => {
    const texto = 'Monto $1.500.000, 24 meses, Δ > $50.000 y ≥ 3 meses, 12:30';
    expect(enmascararRutsEnTexto(texto)).toBe(texto);
  });

  it('no toca ids ni montos largos que no son RUT', () => {
    for (const t of [
      'id 1234567890123',
      'folio 1.234.567.890',
      'Monto $12.345.678',
      'Monto $1.500.000 5 meses',
      '12.345.678 Kilos',
    ]) {
      expect(enmascararRutsEnTexto(t)).toBe(t);
    }
  });
});

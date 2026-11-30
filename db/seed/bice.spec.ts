import { describe, expect, it } from 'vitest';
import { entero, nulo, tablasBice } from './bice.ts';

describe('datos del schema mantenedor de BICE', () => {
  const [metadata, reglas, pausa] = tablasBice();

  it('lee las tres tablas con sus filas', () => {
    expect(metadata?.filas).toHaveLength(388);
    expect(reglas?.filas).toHaveLength(5);
    expect(pausa?.filas).toHaveLength(3);
  });

  it('la metadata cubre los seis tablones con claves únicas', () => {
    const filas = metadata?.filas ?? [];
    const conteo: Record<string, number> = {};
    for (const f of filas) conteo[String(f['NOMBRE_TABLA'])] = (conteo[String(f['NOMBRE_TABLA'])] ?? 0) + 1;
    expect(conteo).toEqual({ BANCO: 44, CLIENTE: 7, CMF: 108, COMERCIAL: 59, ESTRATEGIA: 145, RENTA: 25 });
    expect(new Set(filas.map((f) => `${String(f['NOMBRE_TABLA'])}.${String(f['NOMBRE_COLUMNA'])}`)).size).toBe(388);
    expect(filas.every((f) => typeof f['POSICION'] === 'number')).toBe(true);
  });

  it('convierte version a número y los vacíos a null', () => {
    const activa = reglas?.filas.find((f) => f['regla_id'] === 'REG_EXCL_EDAD_MIN');
    expect(activa?.['version']).toBe(1);
    expect(activa?.['fecha_desactivacion']).toBeNull();
    expect(activa?.['usuario_desactivador']).toBeNull();
    const inactiva = reglas?.filas.find((f) => f['regla_id'] === 'REG_EXCL_RIESGO_ALTO');
    expect(inactiva?.['fecha_desactivacion']).toBe('2026-11-05T09:00:00Z');
  });

  it('nulo y entero', () => {
    expect(nulo('')).toBeNull();
    expect(nulo('x')).toBe('x');
    expect(entero('12')).toBe(12);
    expect(entero('')).toBeNull();
    expect(() => entero('1.5')).toThrow();
  });
});

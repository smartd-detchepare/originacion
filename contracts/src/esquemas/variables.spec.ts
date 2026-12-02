import { describe, expect, it } from 'vitest';
import { ColumnaMetadataSchema, VariablesQuerySchema, VariablesRespuestaSchema } from '../index.js';

const columna = {
  tabla: 'BANCO',
  columna: 'BCO_DEU_COM_BULLET',
  posicion: 10,
  tipoDato: 'NUMERIC',
  anulable: true,
  descripcion: 'Deuda Comercial Bullet Banco',
  fechaCarga: '2026-11-11T14:56:21.387Z',
  enRestriccion: true,
  enNovedad: false,
};

describe('catálogo de variables (solo lectura)', () => {
  it('una columna completa o con todo nulo es válida; sin tabla es inválida', () => {
    expect(ColumnaMetadataSchema.safeParse(columna).success).toBe(true);
    const vacia = { ...columna, posicion: null, tipoDato: null, anulable: null, descripcion: null, fechaCarga: null };
    expect(ColumnaMetadataSchema.safeParse(vacia).success).toBe(true);
    expect(ColumnaMetadataSchema.safeParse({ ...columna, tabla: undefined }).success).toBe(false);
  });

  it('el query acepta tabla y q opcionales, recorta y rechaza caracteres raros o más de 80', () => {
    expect(VariablesQuerySchema.parse({})).toEqual({});
    expect(VariablesQuerySchema.parse({ tabla: ' CMF ', q: ' mora ' })).toEqual({ tabla: 'CMF', q: 'mora' });
    expect(VariablesQuerySchema.safeParse({ tabla: 'CM F' }).success).toBe(false);
    expect(VariablesQuerySchema.safeParse({ tabla: "x';--" }).success).toBe(false);
    expect(VariablesQuerySchema.safeParse({ tabla: 'A'.repeat(81) }).success).toBe(false);
    expect(VariablesQuerySchema.safeParse({ q: 'a'.repeat(101) }).success).toBe(false);
  });

  it('uso admite con, sin, restriccion y novedad; cualquier otro valor es inválido', () => {
    for (const uso of ['con', 'sin', 'restriccion', 'novedad'] as const) {
      expect(VariablesQuerySchema.parse({ uso })).toEqual({ uso });
    }
    expect(VariablesQuerySchema.parse({ tabla: 'CMF', q: 'x', uso: 'sin' })).toEqual({
      tabla: 'CMF',
      q: 'x',
      uso: 'sin',
    });
    expect(VariablesQuerySchema.safeParse({ uso: 'all' }).success).toBe(false);
    expect(VariablesQuerySchema.safeParse({ uso: "sin';--" }).success).toBe(false);
  });

  it('la respuesta lleva items, total y el conteo por tablón', () => {
    const ok = { items: [columna], total: 1, tablas: [{ tabla: 'BANCO', total: 44 }] };
    expect(VariablesRespuestaSchema.safeParse(ok).success).toBe(true);
    expect(VariablesRespuestaSchema.safeParse({ items: [columna], total: 1 }).success).toBe(false);
  });
});

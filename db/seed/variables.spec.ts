import { CrearVariableSchema, VariableSchema } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import { FILTROS } from './definiciones.ts';
import { VARIABLES } from './variables.ts';

describe('catálogo inicial de variables (T7.1)', () => {
  it('tiene una ficha por cada novedad (125) con ids y códigos únicos', () => {
    expect(VARIABLES).toHaveLength(FILTROS.filter((f) => f.etapa === 'NOVEDAD').length);
    expect(VARIABLES).toHaveLength(125);
    expect(new Set(VARIABLES.map((v) => v.id)).size).toBe(VARIABLES.length);
    expect(new Set(VARIABLES.map((v) => v.codigo.toLowerCase())).size).toBe(VARIABLES.length);
  });

  it('reparte por diccionario y tipo como las novedades', () => {
    const contar = (clave: (v: (typeof VARIABLES)[number]) => string): Record<string, number> => {
      const conteo: Record<string, number> = {};
      for (const v of VARIABLES) conteo[clave(v)] = (conteo[clave(v)] ?? 0) + 1;
      return conteo;
    };
    expect(contar((v) => v.diccionario)).toEqual({ BANCO: 8, CMF: 13, ESTRATEGIA: 93, COMERCIAL: 7, RENTA: 4 });
    expect(contar((v) => v.tipo)).toEqual({ literal: 120, rango: 5 });
  });

  it.each(VARIABLES.map((v) => [v.codigo, v] as const))('%s cumple el contrato de una ficha', (_codigo, v) => {
    expect(CrearVariableSchema.safeParse(v).success).toBe(true);
    const ficha = VariableSchema.safeParse({
      ...v,
      version: 1,
      creadoEn: '2026-01-01T00:00:00Z',
      actualizadoEn: '2026-01-01T00:00:00Z',
      actualizadoPor: 'carga-inicial',
    });
    expect(ficha.success, JSON.stringify(ficha.error?.issues)).toBe(true);
  });
});

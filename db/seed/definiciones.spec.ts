import { describe, expect, it } from 'vitest';
import { FILTROS, PARAMETROS, PROCESO, type FiltroSemilla } from './definiciones.ts';

/** Cuenta los filtros que cumplen `clave(f) === valor`, agrupados por la clave. */
function contarPor(filtros: FiltroSemilla[], clave: (f: FiltroSemilla) => string): Record<string, number> {
  const conteo: Record<string, number> = {};
  for (const f of filtros) conteo[clave(f)] = (conteo[clave(f)] ?? 0) + 1;
  return conteo;
}

const restricciones = FILTROS.filter((f) => f.etapa === 'RESTRICCION');
const novedades = FILTROS.filter((f) => f.etapa === 'NOVEDAD');

describe('definiciones iniciales (doc 04, carga inicial)', () => {
  it('tiene 30 restricciones y 125 novedades', () => {
    expect(restricciones).toHaveLength(30);
    expect(novedades).toHaveLength(125);
  });

  it('tiene 3 parámetros de negocio y el estado del proceso', () => {
    expect(PARAMETROS).toHaveLength(3);
    expect(PROCESO.id).toBe('proceso');
    expect(PROCESO.tipo).toBe('proceso');
  });

  it('reparte las restricciones por tipo: window 19, flag 6, slider 4, range 1', () => {
    expect(contarPor(restricciones, (f) => f.tipo)).toEqual({ window: 19, flag: 6, slider: 4, range: 1 });
  });

  it('reparte las restricciones por grupo', () => {
    expect(contarPor(restricciones, (f) => f.grupo)).toEqual({
      renta: 2,
      cmf: 5,
      semanal: 3,
      interno: 7,
      politicas: 10,
      perfil: 3,
    });
  });

  it('tiene 13 restricciones marcadas como pending', () => {
    expect(restricciones.filter((f) => f.definicion['pending'] === true)).toHaveLength(13);
  });

  it('reparte las novedades por tipo: literal 120, rango 5', () => {
    expect(contarPor(novedades, (f) => f.tipo)).toEqual({ literal: 120, rango: 5 });
  });

  it('reparte las novedades por diccionario: BANCO 8, CMF 13, ESTRATEGIA 93, COMERCIAL 7, RENTA 4', () => {
    expect(contarPor(novedades, (f) => f.grupo)).toEqual({
      BANCO: 8,
      CMF: 13,
      ESTRATEGIA: 93,
      COMERCIAL: 7,
      RENTA: 4,
    });
  });

  it('tiene ids únicos y orden igual a la posición dentro de cada etapa', () => {
    expect(new Set(FILTROS.map((f) => f.id)).size).toBe(FILTROS.length);
    restricciones.forEach((f, i) => expect(f.orden).toBe(i));
    novedades.forEach((f, i) => expect(f.orden).toBe(i));
  });
});

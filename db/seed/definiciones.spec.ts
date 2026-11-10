import { DataPorTipo, DefinicionPorTipo, ItemConfigSchema } from '@originacion/contracts';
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

/** Ítem completo como lo ve la API: `data` = `{ on: activo, ...valor }` en filtros; sin `on` en parámetros y proceso. */
const items = [
  ...restricciones.map((f) => ({ seccion: 'restricciones', f, data: { on: f.activo, ...f.valor } })),
  ...novedades.map((f) => ({ seccion: 'novedades', f, data: { on: f.activo, ...f.valor } })),
  ...PARAMETROS.map((f) => ({ seccion: 'parametros', f, data: { ...f.valor } })),
  { seccion: 'proceso', f: PROCESO, data: { ...PROCESO.valor } },
].map(({ seccion, f, data }) => ({
  id: f.id,
  tipo: f.tipo,
  definicion: f.definicion,
  data,
  item: {
    id: f.id,
    seccion,
    grupo: 'grupo' in f ? f.grupo : null,
    nombre: f.nombre,
    codigos: f.codigos,
    tipo: f.tipo,
    definicion: f.definicion,
    data,
    orden: f.orden,
    version: 1,
    por: 'carga-inicial',
    porNombre: 'Carga inicial',
    en: '2026-01-01T00:00:00Z',
  },
}));

describe('definiciones iniciales cumplen los esquemas de @originacion/contracts', () => {
  it('cubre los 159 ítems (30 + 125 + 3 + 1)', () => {
    expect(items).toHaveLength(159);
  });

  it.each(items)(
    '$id ($tipo): definición, data e ítem completo son válidos',
    ({ id, tipo, definicion, data, item }) => {
      const def = DefinicionPorTipo[tipo].safeParse(definicion);
      expect(def.success, `${id} definicion: ${def.error?.message}`).toBe(true);
      const dat = DataPorTipo[tipo].safeParse(data);
      expect(dat.success, `${id} data: ${dat.error?.message}`).toBe(true);
      const cfg = ItemConfigSchema.safeParse(item);
      expect(cfg.success, `${id} item: ${cfg.error?.message}`).toBe(true);
    },
  );
});

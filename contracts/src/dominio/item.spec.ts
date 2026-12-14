import { describe, expect, it } from 'vitest';
import {
  DataItemSchema,
  DataPorTipo,
  DefinicionPorTipo,
  ExcluyeSchema,
  ItemConfigSchema,
  PlantillaReglaSchema,
  TipoItemSchema,
} from './item.js';
import type { TipoItem } from './item.js';

const validos: Record<TipoItem, { data: unknown; invalido: unknown; definicion: unknown; defInvalida: unknown }> = {
  window: {
    data: { on: true, meses: 12, monto: 500000 },
    invalido: { on: true, meses: -1, monto: 500000 },
    definicion: { buckets: [1, 6, 12], hasMonto: true },
    defInvalida: { buckets: [0, 6] },
  },
  slider: {
    data: { on: true, value: 450000 },
    invalido: { on: true, value: '450000' },
    definicion: { label: 'Renta mínima', fmt: 'clp', min: 0, max: 1000000, step: 10000, dir: '>=', inv: '<' },
    defInvalida: { fmt: 'clp', min: 0, max: 10, step: 0 },
  },
  flag: {
    data: { on: false, value: true },
    invalido: { on: false, value: 'si' },
    definicion: {},
    defInvalida: { pending: 'si' },
  },
  range: {
    data: { on: true, value: [10, 20] },
    invalido: { on: true, value: [10] },
    definicion: { fmt: 'edad', unit: 'años', min: 18, max: 80, step: 1 },
    defInvalida: { fmt: 'edad', min: 18 },
  },
  rango: {
    data: { on: true, monto: 1000, meses: 6 },
    invalido: { on: true, monto: -1, meses: 6 },
    definicion: {},
    defInvalida: { inactiva: 'no' },
  },
  literal: {
    data: { on: true },
    invalido: { on: 'true' },
    definicion: { desc: 'texto' },
    defInvalida: { desc: 5 },
  },
  date: {
    data: { value: '2026-11-10' },
    invalido: { value: '10-11-2026' },
    definicion: {},
    defInvalida: { missing: 1 },
  },
  lockwin: {
    data: { value: [23, 4] },
    invalido: { value: [24, 4] },
    definicion: {},
    defInvalida: { aplica: 3 },
  },
  proceso: {
    data: { activo: false, hasta: '2026-12-01' },
    invalido: { activo: false, hasta: '2026-13-01' },
    definicion: {},
    defInvalida: { detalle: 1 },
  },
};

const base = {
  id: 'x_item',
  seccion: 'restricciones',
  grupo: 'renta',
  nombre: 'Ítem de prueba',
  codigos: ['CAMPO_A'],
  orden: 0,
  version: 3,
  por: 'ana@demo.local',
  porNombre: 'Ana Rojas',
  en: '2026-11-10T12:00:00Z',
};

describe('dominio/item', () => {
  it('lista los 9 tipos de ítem', () => {
    expect(TipoItemSchema.options).toHaveLength(9);
  });

  describe.each(TipoItemSchema.options)('tipo %s', (tipo) => {
    const caso = validos[tipo];

    it('data: acepta un ejemplo válido y rechaza uno inválido', () => {
      expect(DataPorTipo[tipo].safeParse(caso.data).success).toBe(true);
      expect(DataPorTipo[tipo].safeParse(caso.invalido).success).toBe(false);
    });

    it('data: rechaza claves desconocidas', () => {
      expect(DataPorTipo[tipo].safeParse({ ...(caso.data as object), extra: 1 }).success).toBe(false);
    });

    it('definición: acepta válida y rechaza inválida', () => {
      expect(DefinicionPorTipo[tipo].safeParse(caso.definicion).success).toBe(true);
      expect(DefinicionPorTipo[tipo].safeParse(caso.defInvalida).success).toBe(false);
    });

    it('ItemConfig: acepta el ítem completo y rechaza data inválida', () => {
      const ok = { ...base, tipo, definicion: caso.definicion, data: caso.data };
      expect(ItemConfigSchema.safeParse(ok).success).toBe(true);
      expect(ItemConfigSchema.safeParse({ ...ok, data: caso.invalido }).success).toBe(false);
    });
  });

  it('DataItemSchema acepta cada ejemplo válido y rechaza formas desconocidas', () => {
    for (const tipo of TipoItemSchema.options) {
      expect(DataItemSchema.safeParse(validos[tipo].data).success).toBe(true);
    }
    expect(DataItemSchema.safeParse({ on: true, value: 'x' }).success).toBe(false);
    expect(DataItemSchema.safeParse({}).success).toBe(false);
  });

  it('window de corte semanal: buckets vacío y meses 0 son válidos; meses negativo no', () => {
    expect(DefinicionPorTipo.window.safeParse({ buckets: [], hasMonto: true }).success).toBe(true);
    expect(DataPorTipo.window.safeParse({ on: true, meses: 0, monto: 0 }).success).toBe(true);
    expect(DataPorTipo.window.safeParse({ on: true, meses: -1, monto: 0 }).success).toBe(false);
    expect(DataItemSchema.safeParse({ on: true, meses: 0, monto: 0 }).success).toBe(true);
  });

  it('range acepta la forma de restricción (con on) y la de parámetro de horas (sin on)', () => {
    expect(DataPorTipo.range.safeParse({ value: [9, 18] }).success).toBe(true);
    expect(DataPorTipo.range.safeParse({ value: [9, 25] }).success).toBe(false);
  });

  it('ItemConfig rechaza un tipo desconocido y un id vacío', () => {
    const ok = { ...base, tipo: 'literal', definicion: {}, data: { on: true } };
    expect(ItemConfigSchema.safeParse({ ...ok, tipo: 'otro' }).success).toBe(false);
    expect(ItemConfigSchema.safeParse({ ...ok, id: '' }).success).toBe(false);
    expect(ItemConfigSchema.safeParse({ ...ok, grupo: null, seccion: 'proceso' }).success).toBe(true);
  });
});

describe('flag con columnas elegibles', () => {
  it('la data admite `columnas` (al menos una) y la definición `elegirColumnas`', () => {
    expect(DataPorTipo.flag.safeParse({ on: true, value: true, columnas: ['A_1'] }).success).toBe(true);
    expect(DataPorTipo.flag.safeParse({ on: true, value: true, columnas: [] }).success).toBe(false);
    expect(DefinicionPorTipo.flag.safeParse({ elegirColumnas: true }).success).toBe(true);
    expect(DefinicionPorTipo.flag.safeParse({ elegirColumnas: 'si' }).success).toBe(false);
  });
});

describe('definición: excluye y plantilla', () => {
  it('acepta el comparador (con o sin valor) y la plantilla CMF_SEMANAL', () => {
    expect(ExcluyeSchema.safeParse({ operador: '>', valor: 0 }).success).toBe(true);
    expect(ExcluyeSchema.safeParse({ operador: '=' }).success).toBe(true);
    expect(PlantillaReglaSchema.safeParse('CMF_SEMANAL').success).toBe(true);
  });

  it('rechaza operadores y plantillas desconocidos', () => {
    expect(ExcluyeSchema.safeParse({ operador: '>=' }).success).toBe(false);
    expect(ExcluyeSchema.safeParse({ operador: '>', extra: 1 }).success).toBe(false);
    expect(PlantillaReglaSchema.safeParse('OTRA').success).toBe(false);
  });
});

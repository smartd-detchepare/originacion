import { describe, expect, it } from 'vitest';
import {
  ConflictoVariableRespuestaSchema,
  CrearVariableSchema,
  EditarVariableSchema,
  EliminarVariableQuerySchema,
  VariableSchema,
  VariablesQuerySchema,
} from '../index.js';

const en = '2026-11-11T12:00:00Z';
const ficha = {
  id: 'n_BCO_DEU_CON_CUO',
  codigo: 'BCO_DEU_CON_CUO',
  nombre: 'Deuda consumo cuotas',
  diccionario: 'BANCO',
  tipo: 'rango',
  descripcion: 'Recálculo Oferta',
  activa: true,
  version: 1,
  creadoEn: en,
  actualizadoEn: en,
  actualizadoPor: 'luis.perez@demo.local',
};

describe('variables', () => {
  it('ficha válida y con diccionario o tipo desconocido inválida', () => {
    expect(VariableSchema.safeParse(ficha).success).toBe(true);
    expect(VariableSchema.safeParse({ ...ficha, diccionario: 'OTRO' }).success).toBe(false);
    expect(VariableSchema.safeParse({ ...ficha, tipo: 'window' }).success).toBe(false);
    expect(VariableSchema.safeParse({ ...ficha, version: 0 }).success).toBe(false);
  });

  it('crear: aplica valores por defecto y recorta espacios', () => {
    const r = CrearVariableSchema.parse({
      codigo: ' ABC_1 ',
      nombre: ' Una variable ',
      diccionario: 'CMF',
      tipo: 'literal',
    });
    expect(r).toEqual({
      codigo: 'ABC_1',
      nombre: 'Una variable',
      diccionario: 'CMF',
      tipo: 'literal',
      descripcion: '',
      activa: true,
    });
  });

  it('crear: rechaza código vacío, con caracteres no permitidos o muy largo', () => {
    const base = { nombre: 'x', diccionario: 'CMF', tipo: 'literal' };
    expect(CrearVariableSchema.safeParse({ ...base, codigo: '  ' }).success).toBe(false);
    expect(CrearVariableSchema.safeParse({ ...base, codigo: 'con espacio' }).success).toBe(false);
    expect(CrearVariableSchema.safeParse({ ...base, codigo: 'ñandú' }).success).toBe(false);
    expect(CrearVariableSchema.safeParse({ ...base, codigo: 'A'.repeat(81) }).success).toBe(false);
    expect(CrearVariableSchema.safeParse({ ...base, codigo: 'A'.repeat(80) }).success).toBe(true);
  });

  it('crear: nombre y descripción con largo máximo', () => {
    const base = { codigo: 'A', diccionario: 'RENTA', tipo: 'rango' };
    expect(CrearVariableSchema.safeParse({ ...base, nombre: 'n'.repeat(201) }).success).toBe(false);
    expect(CrearVariableSchema.safeParse({ ...base, nombre: 'n', descripcion: 'd'.repeat(501) }).success).toBe(false);
  });

  it('editar: exige versión y al menos un campo', () => {
    expect(EditarVariableSchema.safeParse({ version: 2, nombre: 'Nuevo' }).success).toBe(true);
    expect(EditarVariableSchema.safeParse({ version: 2, activa: false }).success).toBe(true);
    expect(EditarVariableSchema.safeParse({ nombre: 'Nuevo' }).success).toBe(false);
    expect(EditarVariableSchema.safeParse({ version: 2 }).success).toBe(false);
    expect(EditarVariableSchema.safeParse({ version: 0, nombre: 'x' }).success).toBe(false);
  });

  it('eliminar: la versión viaja en la query como texto', () => {
    expect(EliminarVariableQuerySchema.parse({ version: '3' })).toEqual({ version: 3 });
    expect(EliminarVariableQuerySchema.safeParse({}).success).toBe(false);
  });

  it('listado: filtros opcionales', () => {
    expect(VariablesQuerySchema.parse({})).toEqual({});
    expect(VariablesQuerySchema.parse({ diccionario: 'BANCO', q: ' cuo ' })).toEqual({
      diccionario: 'BANCO',
      q: 'cuo',
    });
    expect(VariablesQuerySchema.safeParse({ diccionario: 'X' }).success).toBe(false);
  });

  it('409: trae la ficha del servidor o null', () => {
    expect(ConflictoVariableRespuestaSchema.safeParse({ code: 'CONFLICTO', servidor: ficha }).success).toBe(true);
    expect(ConflictoVariableRespuestaSchema.safeParse({ code: 'CONFLICTO', servidor: null }).success).toBe(true);
    expect(ConflictoVariableRespuestaSchema.safeParse({ code: 'CONFLICTO' }).success).toBe(false);
  });
});

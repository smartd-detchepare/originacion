import { describe, expect, it } from 'vitest';
import { filtroAItem, parametroAItem } from './configuracion.repository.js';

const BASE = {
  nombre: 'Nombre',
  codigos: ['campo'],
  orden: '4', // INT64 puede llegar como texto
  version: 2,
  actualizado_por: 'ana@demo.local',
  actualizado_nombre: 'Ana Rojas',
  actualizado_en: new Date('2026-11-10T12:00:00.000Z'),
};

describe('mapeo fila → ítem', () => {
  it('filtro: data = {on: activo, ...valor}, sección por etapa y metadatos de autoría', () => {
    const item = filtroAItem({
      ...BASE,
      id: 'r_renta_min',
      etapa: 'RESTRICCION',
      grupo: 'renta',
      tipo: 'slider',
      definicion: { fmt: 'clp', min: 0, max: 10, step: 1 },
      valor: { value: 5 },
      activo: false,
    });
    expect(item).toMatchObject({
      seccion: 'restricciones',
      grupo: 'renta',
      orden: 4,
      version: 2,
      por: 'ana@demo.local',
      porNombre: 'Ana Rojas',
      en: '2026-11-10T12:00:00.000Z',
      data: { on: false, value: 5 },
    });
  });

  it('novedad literal: data = {on}', () => {
    const item = filtroAItem({
      ...BASE,
      id: 'n_x',
      etapa: 'NOVEDAD',
      grupo: 'BANCO',
      tipo: 'literal',
      definicion: {},
      valor: {},
      activo: true,
    });
    expect(item).toMatchObject({ seccion: 'novedades', data: { on: true } });
  });

  it('parámetro: data es `valor` sin `on`; `proceso` va en su propia sección', () => {
    expect(
      parametroAItem({ ...BASE, id: 'p_full', tipo: 'date', definicion: {}, valor: { value: '2026-07-20' } }),
    ).toMatchObject({ seccion: 'parametros', grupo: null, data: { value: '2026-07-20' } });
    expect(
      parametroAItem({ ...BASE, id: 'proceso', tipo: 'proceso', definicion: {}, valor: { activo: true, hasta: null } }),
    ).toMatchObject({ seccion: 'proceso', data: { activo: true, hasta: null } });
  });

  it('una fila que no cumple el contrato falla nombrando el ítem, sin volcar valores', () => {
    const fila = { ...BASE, id: 'p_mal', tipo: 'date', definicion: {}, valor: { value: 'secreto-no-fecha' } };
    expect(() => parametroAItem(fila)).toThrow(/'p_mal'/);
    expect(() => parametroAItem(fila)).not.toThrow(/secreto-no-fecha/);
  });
});

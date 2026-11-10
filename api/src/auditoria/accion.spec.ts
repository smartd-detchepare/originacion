import { ItemConfigSchema, type DataItem } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import { deducirAccion } from './accion.js';

const item = (tipo: string, seccion: string, definicion: Record<string, unknown>, data: Record<string, unknown>) =>
  ItemConfigSchema.parse({
    id: 'x',
    seccion,
    grupo: seccion === 'restricciones' ? 'g' : null,
    nombre: 'X',
    codigos: [],
    tipo,
    definicion,
    data,
    orden: 0,
    version: 1,
    por: 'a@demo.local',
    porNombre: 'A',
    en: '2026-11-10T12:00:00.000Z',
  });
const accion = (i: ReturnType<typeof item>, d: Record<string, unknown>) => deducirAccion(i, d as DataItem);

describe('deducirAccion', () => {
  const slider = item('slider', 'restricciones', { fmt: 'clp', min: 0, max: 10, step: 1 }, { on: true, value: 5 });

  it('activar / desactivar cuando solo cambia `on`', () => {
    expect(accion(slider, { on: false, value: 5 })).toBe('desactivar');
    const apagado = item('slider', 'restricciones', { fmt: 'clp', min: 0, max: 10, step: 1 }, { on: false, value: 5 });
    expect(accion(apagado, { value: 5, on: true })).toBe('activar'); // el orden de las claves no importa
  });

  it('editar si cambia el valor, aunque también cambie `on`, o si no cambia nada', () => {
    expect(accion(slider, { on: true, value: 6 })).toBe('editar');
    expect(accion(slider, { on: false, value: 6 })).toBe('editar');
    expect(accion(slider, { on: true, value: 5 })).toBe('editar');
  });

  it('editar en parámetros (no tienen `on`)', () => {
    const p = item('date', 'parametros', {}, { value: '2026-07-20' });
    expect(accion(p, { value: '2026-08-01' })).toBe('editar');
  });

  it('proceso: detener / reactivar según quede `activo`', () => {
    const activo = item('proceso', 'proceso', {}, { activo: true, hasta: null });
    const detenido = item('proceso', 'proceso', {}, { activo: false, hasta: null });
    expect(accion(activo, { activo: false, hasta: '2026-12-01' })).toBe('detener');
    expect(accion(detenido, { activo: true, hasta: null })).toBe('reactivar');
  });
});

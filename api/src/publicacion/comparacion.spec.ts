import { describe, expect, it } from 'vitest';
import { compararControl, compararPorClave, compararReglas, normalizar, planificarPublicacion } from './comparacion.js';

const AHORA = new Date('2026-11-10T15:30:00.000Z');
const sello = { ahora: AHORA, usuario: 'ana@demo.local' };

const regla = (extra: Record<string, unknown> = {}) => ({
  regla_id: 'r1',
  version: 7, // la del filtro: no cuenta
  nombre: 'Regla 1',
  descripcion: null,
  tipo_regla: 'CONDICIONES',
  aplica_a: 'AMBOS',
  motivo_exclusion: 'Motivo',
  efecto_oferta: 'DAR_DE_BAJA',
  estado_activo: true,
  fecha_aplicacion: new Date('2020-01-01'),
  usuario_aplicador: 'otro',
  ...extra,
});
const cond = (extra: Record<string, unknown> = {}) => ({
  regla_id: 'r1',
  version: 7,
  condicion_id: 1,
  nombre_tabla: 'T',
  nombre_columna: 'C',
  operador: '<>',
  valor_corte: '1',
  valor_corte_hasta: null,
  nulo_cumple: true,
  ...extra,
});

describe('normalizar', () => {
  it('iguala texto numérico, fechas y nulos', () => {
    expect(normalizar('1000', 'numero')).toBe(1000);
    expect(normalizar(undefined, 'texto')).toBeNull();
    expect(normalizar({ value: '2026-11-10' }, 'fecha')).toBe('2026-11-10');
    expect(normalizar(new Date('2026-11-10T03:00:00Z'), 'fecha')).toBe('2026-11-10');
  });
});

describe('compararReglas', () => {
  it('regla nueva: versión 1 con sus condiciones, fecha y autor del guardado', () => {
    const r = compararReglas([regla()], [cond()], { reglas: [], condiciones: [] }, sello);
    expect(r.reglas).toHaveLength(1);
    expect(r.reglas[0]).toMatchObject({ version: 1, fecha_aplicacion: AHORA, usuario_aplicador: sello.usuario });
    expect(r.reglas[0]?.['fecha_desactivacion']).toBeNull();
    expect(r.condiciones).toEqual([expect.objectContaining({ version: 1, condicion_id: 1 })]);
  });

  it('sin cambio de negocio no crea versión, aunque cambien fechas, autor y versión del filtro', () => {
    const publicado = { reglas: [regla({ version: 3, usuario_aplicador: 'x' })], condiciones: [cond({ version: 3 })] };
    expect(compararReglas([regla({ version: 99 })], [cond({ version: 99 })], publicado, sello)).toEqual({
      reglas: [],
      condiciones: [],
    });
  });

  it('cambio en una condición: versión = máxima publicada + 1', () => {
    const publicado = { reglas: [regla({ version: 3 })], condiciones: [cond({ version: 3 })] };
    const r = compararReglas([regla()], [cond({ valor_corte: '2' })], publicado, sello);
    expect(r.reglas[0]).toMatchObject({ version: 4 });
    expect(r.condiciones[0]).toMatchObject({ version: 4, valor_corte: '2' });
  });

  it('desactivar crea versión nueva con fecha y autor de desactivación', () => {
    const publicado = { reglas: [regla({ version: 2 })], condiciones: [cond({ version: 2 })] };
    const r = compararReglas([regla({ estado_activo: false })], [cond()], publicado, sello);
    expect(r.reglas[0]).toMatchObject({
      version: 3,
      estado_activo: false,
      fecha_desactivacion: AHORA,
      usuario_desactivador: sello.usuario,
    });
  });

  it('regla publicada que ya no sale se desactiva copiando sus condiciones; si ya estaba desactivada, nada', () => {
    const publicado = { reglas: [regla({ version: 2 })], condiciones: [cond({ version: 2 })] };
    const r = compararReglas([], [], publicado, sello);
    expect(r.reglas[0]).toMatchObject({ version: 3, estado_activo: false, usuario_desactivador: sello.usuario });
    expect(r.condiciones).toEqual([expect.objectContaining({ version: 3, nombre_columna: 'C' })]);
    const inactiva = { reglas: [regla({ estado_activo: false })], condiciones: [] };
    expect(compararReglas([], [], inactiva, sello)).toEqual({ reglas: [], condiciones: [] });
  });
});

describe('compararPorClave', () => {
  const clave = [{ nombre: 'k', tipo: 'texto' as const }];
  const negocio = [{ nombre: 'v', tipo: 'numero' as const }];
  it('inserta, actualiza y borra; ignora el sello al comparar y lo pone al escribir', () => {
    const plan = compararPorClave(
      [
        { k: 'a', v: '1', f: 'x' },
        { k: 'b', v: '2' },
        { k: 'c', v: 3 },
      ],
      [
        { k: 'a', v: 1, f: 'otra' },
        { k: 'b', v: 9 },
        { k: 'z', v: 1 },
      ],
      clave,
      negocio,
      { f: 'sello' },
    );
    expect(plan.insertar).toEqual([{ k: 'c', v: 3, f: 'sello' }]);
    expect(plan.actualizar).toEqual([{ k: 'b', v: '2', f: 'sello' }]);
    expect(plan.borrar).toEqual([{ k: 'z' }]);
  });
});

describe('compararControl', () => {
  const fila = (fecha_desde: string, pausa: boolean, motivo = 'Operación normal') => ({
    fecha_desde,
    solicitar_pausa: pausa,
    tipo_envio: 'NORMAL',
    motivo_operacion: motivo,
  });
  const s = { fecha_actualizacion: AHORA, usuario_operador: 'u' };

  it('omite la fila de hoy si es igual al estado vigente; no toca las pasadas', () => {
    const plan = compararControl(
      [fila('2026-11-10', false)],
      [fila('2026-11-01', false), fila('2026-11-05', false)],
      '2026-11-10',
      s,
    );
    expect(plan).toEqual({ insertar: [], actualizar: [], borrar: [] });
  });

  it('inserta hoy cuando difiere del vigente y borra las futuras sobrantes (reanudar)', () => {
    const plan = compararControl(
      [fila('2026-11-10', false)],
      [fila('2026-11-01', true, 'x'), fila('2026-11-10', true, 'x'), fila('2026-11-15', false)],
      '2026-11-10',
      s,
    );
    expect(plan.actualizar).toHaveLength(1);
    expect(plan.actualizar[0]).toMatchObject({ fecha_desde: '2026-11-10', solicitar_pausa: false });
    expect(plan.borrar).toEqual([{ fecha_desde: '2026-11-15' }]);
    expect(plan.insertar).toEqual([]);
  });

  it('si la fila de hoy publicada ya es igual al vigente se borra', () => {
    const plan = compararControl(
      [fila('2026-11-10', false)],
      [fila('2026-11-01', false), fila('2026-11-10', true)],
      '2026-11-10',
      s,
    );
    expect(plan.borrar).toEqual([{ fecha_desde: '2026-11-10' }]);
  });
});

describe('planificarPublicacion', () => {
  it('con excepciones sin leer (null) no las toca', () => {
    const propuesta = {
      reglas: [],
      condiciones: [],
      novedades: [],
      excepciones: [],
      parametros: [],
      control: [],
      observaciones: [],
    };
    const plan = planificarPublicacion(
      propuesta,
      { reglas: [], condiciones: [], novedades: [], parametros: [], excepciones: null, control: [] },
      '2026-11-10',
      sello,
    );
    expect(plan.excepciones).toBeNull();
  });
});

describe('normalizar NUMERIC', () => {
  it('acepta el objeto de Spanner', () => {
    expect(normalizar({ value: '600000' }, 'numero')).toBe(600000);
  });
});

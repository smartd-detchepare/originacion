import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generarSqlAjusteBbp12, NOVEDADES_ELIMINADAS } from '../../../db/scripts/exportar-ajuste-bbp-v1-2-sql.ts';
import { leerSentencias } from '../../../db/scripts/verificar-sql.ts';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

const RAIZ = resolve(import.meta.dirname, '..', '..', '..');

/**
 * `definiciones.sql` de la carga anterior, fijada en el commit 16e3ef1 (cierre de la fase 15, antes del BBP v1.2).
 * Si no se puede leer, la prueba FALLA: saltarla dejaría el ajuste sin verificar.
 */
function cargaAnterior(): string {
  try {
    // Ese archivo nombra las tablas sin schema (eran del schema por defecto); ahora viven en `mantenedor_config`.
    return execFileSync('git', ['show', '16e3ef1:db/seed/sql/definiciones.sql'], {
      cwd: RAIZ,
      encoding: 'utf-8',
    }).replace(/\b(INTO) (filtro|parametro_proceso|config_estado)\b/g, '$1 mantenedor_config.$2');
  } catch (error: unknown) {
    throw new Error(
      `No se pudo leer 16e3ef1:db/seed/sql/definiciones.sql (¿existe el commit 16e3ef1 en este clon?): ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

interface Fila {
  id: string;
  nombre: string;
  grupo: string;
  codigos: string[];
  tipo: string;
  definicion: unknown;
  orden: number;
  activo: boolean;
  valor: unknown;
  version: string | number;
}

const COLUMNAS = 'id, nombre, grupo, codigos, tipo, definicion, orden, activo, valor, version';
const vigentes = async (b: BaseTemporal, etapa: string): Promise<Fila[]> => {
  const [filas] = await b.database.run({
    sql: `SELECT ${COLUMNAS} FROM mantenedor_config.filtro WHERE etapa = @etapa AND eliminado = false ORDER BY id`,
    params: { etapa },
    json: true,
  });
  return filas as unknown as Fila[];
};

async function ejecutar(b: BaseTemporal, sql: string): Promise<void> {
  for (const s of leerSentencias(sql)) {
    await b.database.runTransactionAsync(async (tx) => {
      await tx.runUpdate({ sql: s });
      await tx.commit();
    });
  }
}

const sinVersion = (fila: Fila): Omit<Fila, 'version'> => {
  const { version, ...resto } = fila;
  return version === undefined ? fila : resto;
};

describe('ajuste BBP v1.2 sobre una base con la carga anterior', () => {
  let nueva: BaseTemporal;
  let vieja: BaseTemporal;
  const versionesAntes = new Map<string, number>();

  beforeAll(async () => {
    nueva = await crearBaseTemporal({ sembrar: true });
    vieja = await crearBaseTemporal();
    await ejecutar(vieja, cargaAnterior());
    // Lo que editaron los analistas antes del ajuste: debe conservarse.
    await ejecutar(
      vieja,
      `UPDATE mantenedor_config.filtro SET activo = false WHERE id = 'r_norm';
UPDATE mantenedor_config.filtro SET valor = JSON '{"value":true}', activo = false WHERE id = 'r_cast_int';
UPDATE mantenedor_config.filtro SET valor = JSON '{"meses":6,"monto":900000,"columnas":["CAST_CMF_2_6"]}' WHERE id = 'r_cast_dir_cmf';
UPDATE mantenedor_config.filtro SET valor = JSON '{"monto":900000,"meses":3}', activo = false WHERE id = 'n_BCO_DEU_CON_CUO';
UPDATE mantenedor_config.filtro SET activo = false WHERE id = 'n_PAU_REN_LIQ_UF';`,
    );
    const [previas] = await vieja.database.run({ sql: `SELECT id, version FROM mantenedor_config.filtro`, json: true });
    for (const f of previas as unknown as { id: string; version: string | number }[])
      versionesAntes.set(f.id, Number(f.version));
    await ejecutar(vieja, generarSqlAjusteBbp12());
    await ejecutar(vieja, generarSqlAjusteBbp12()); // idempotente
  });

  afterAll(async () => {
    await nueva?.borrar();
    await vieja?.borrar();
  });

  it('las restricciones quedan con el nombre y la definición de una base nueva, y conservan activo y valor', async () => {
    const esperado = await vigentes(nueva, 'RESTRICCION');
    const real = await vigentes(vieja, 'RESTRICCION');
    expect(esperado).toHaveLength(16);
    expect(real).toHaveLength(16);
    const editadas = new Set(['r_norm', 'r_cast_int', 'r_cast_dir_cmf']);
    for (const f of esperado) {
      const r = real.find((x) => x.id === f.id);
      expect(r, f.id).toBeDefined();
      if (editadas.has(f.id)) {
        // Solo cambian nombre y definición; activo y valor son los que dejaron los analistas.
        expect({ ...sinVersion(r!), activo: 0, valor: 0 }, f.id).toEqual({ ...sinVersion(f), activo: 0, valor: 0 });
      } else {
        expect(sinVersion(r!), f.id).toEqual(sinVersion(f));
      }
    }
    const byId = (id: string) => real.find((x) => x.id === id)!;
    expect(byId('r_norm').activo).toBe(false);
    expect(byId('r_cast_int').activo).toBe(false);
    expect(byId('r_cast_dir_cmf').valor).toEqual({ meses: 6, monto: 900000, columnas: ['CAST_CMF_2_6'] });
    expect(byId('r_norm').nombre).toBe('Normalización, últimos 6 meses');
    expect(byId('r_norm').definicion).toMatchObject({ elegirColumnas: true });
    expect(byId('r_mora_int').definicion).not.toHaveProperty('elegirColumnas');
  });

  it('las novedades vigentes quedan iguales a las de una base nueva (salvo lo editado) y suman 139', async () => {
    const esperado = await vigentes(nueva, 'NOVEDAD');
    const real = await vigentes(vieja, 'NOVEDAD');
    expect(esperado).toHaveLength(139);
    expect(real).toHaveLength(139);
    for (const f of esperado) {
      const r = real.find((x) => x.id === f.id);
      expect(r, f.id).toBeDefined();
      if (f.id === 'n_BCO_DEU_CON_CUO') {
        expect(r!.valor).toEqual({ monto: 900000, meses: 3 });
        expect(r!.activo).toBe(false);
        expect(r!.definicion).toEqual(f.definicion);
        expect(r!.orden).toBe(f.orden);
      } else {
        expect(sinVersion(r!), f.id).toEqual(sinVersion(f));
      }
    }
  });

  it('las 3 novedades que salen quedan eliminadas, con la versión subida una sola vez', async () => {
    const [eliminadas] = await vieja.database.run({
      sql: `SELECT id, version FROM mantenedor_config.filtro WHERE id IN UNNEST(@ids) AND eliminado = true ORDER BY id`,
      params: { ids: [...NOVEDADES_ELIMINADAS] },
      json: true,
    });
    expect(eliminadas).toHaveLength(3);
    for (const f of eliminadas as unknown as { id: string; version: string | number }[])
      expect(Number(f.version)).toBe((versionesAntes.get(f.id) ?? -1) + 1);
    const [total] = await vieja.database.run({
      sql: `SELECT COUNT(*) AS n FROM mantenedor_config.filtro WHERE eliminado = true`,
      json: true,
    });
    expect(Number((total[0] as { n: string | number }).n)).toBe(3);
  });

  it('el diccionario adicional queda apagado y marcado «Por definir»; sube config_estado en cada corrida', async () => {
    const adicional = (await vigentes(vieja, 'NOVEDAD')).filter((f) => f.grupo === 'ADICIONAL');
    expect(adicional).toHaveLength(13);
    for (const f of adicional) {
      expect(f.activo, f.id).toBe(false);
      expect(f.definicion, f.id).toMatchObject({ detalle: 'Por definir', missing: true });
    }
    const [estado] = await vieja.database.run({
      sql: `SELECT version FROM mantenedor_config.config_estado`,
      json: true,
    });
    expect(Number((estado[0] as { version: string | number }).version)).toBe(3); // 1 + dos corridas
  });
});

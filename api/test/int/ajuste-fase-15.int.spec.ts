import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generarSqlAjusteFase15, RESTRICCIONES_ELIMINADAS } from '../../../db/scripts/exportar-ajuste-fase-15-sql.ts';
import { sembrarDefiniciones } from '../../../db/scripts/sembrar.ts';
import { leerSentencias } from '../../../db/scripts/verificar-sql.ts';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

const RAIZ = resolve(import.meta.dirname, '..', '..', '..');

/**
 * `definiciones.sql` de la carga anterior, fijada en el commit 5266c70 (T14.6: la carga previa a la fase 15; el tag fase-14 es anterior y no la trae).
 * Si no se puede leer, la prueba FALLA: saltarla dejaría el ajuste sin verificar.
 */
function cargaAnterior(): string {
  try {
    // Ese archivo nombra las tablas sin schema (eran del schema por defecto); ahora viven en `mantenedor_config`.
    return execFileSync('git', ['show', '5266c70:db/seed/sql/definiciones.sql'], {
      cwd: RAIZ,
      encoding: 'utf-8',
    }).replace(/\b(INTO) (filtro|parametro_proceso|config_estado)\b/g, '$1 mantenedor_config.$2');
  } catch (error: unknown) {
    throw new Error(
      `No se pudo leer 5266c70:db/seed/sql/definiciones.sql (¿existe el commit 5266c70 en este clon?): ${error instanceof Error ? error.message : String(error)}`,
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
}

const COLUMNAS = 'id, nombre, grupo, codigos, tipo, definicion, orden, activo, valor';
const noEliminadas = async (b: BaseTemporal): Promise<Fila[]> => {
  const [filas] = await b.database.run({
    sql: `SELECT ${COLUMNAS} FROM mantenedor_config.filtro WHERE etapa = 'RESTRICCION' AND eliminado = false ORDER BY id`,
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

describe('ajuste de la fase 15 sobre una base con la carga anterior', () => {
  let nueva: BaseTemporal;
  let vieja: BaseTemporal;
  const versionesAntes = new Map<string, number>();

  beforeAll(async () => {
    const anterior = cargaAnterior();
    nueva = await crearBaseTemporal({ sembrar: true });
    vieja = await crearBaseTemporal();
    await ejecutar(vieja, anterior);
    const [previas] = await vieja.database.run({ sql: `SELECT id, version FROM mantenedor_config.filtro`, json: true });
    for (const f of previas as unknown as { id: string; version: string | number }[])
      versionesAntes.set(f.id, Number(f.version));
    await ejecutar(vieja, generarSqlAjusteFase15());
    await ejecutar(vieja, generarSqlAjusteFase15()); // idempotente
  });

  afterAll(async () => {
    await nueva?.borrar();
    await vieja?.borrar();
  });

  it('las restricciones no eliminadas quedan iguales a las de una base nueva', async () => {
    const esperado = await noEliminadas(nueva);
    expect(esperado).toHaveLength(16);
    expect(await noEliminadas(vieja)).toEqual(esperado);
  });

  it('las 16 que salen quedan eliminadas, con la versión subida; las novedades no cambian', async () => {
    const [bajas] = await vieja.database.run({
      sql: `SELECT COUNT(*) AS n FROM mantenedor_config.filtro WHERE etapa = 'RESTRICCION' AND eliminado = true`,
      json: true,
    });
    expect(Number((bajas[0] as { n: string | number }).n)).toBe(16);
    const [eliminadas] = await vieja.database.run({
      sql: `SELECT id, version FROM mantenedor_config.filtro WHERE id IN UNNEST(@ids) AND eliminado = true ORDER BY id`,
      params: { ids: [...RESTRICCIONES_ELIMINADAS] },
      json: true,
    });
    expect(eliminadas).toHaveLength(16);
    // Subió una sola vez aunque el ajuste corrió dos veces: la segunda no toca las ya eliminadas.
    for (const f of eliminadas as unknown as { id: string; version: string | number }[])
      expect(Number(f.version)).toBe((versionesAntes.get(f.id) ?? -1) + 1);
    const [novedades] = await vieja.database.run({
      sql: `SELECT COUNT(*) AS n, MAX(version) AS v FROM mantenedor_config.filtro WHERE etapa = 'NOVEDAD'`,
      json: true,
    });
    expect(novedades[0]).toMatchObject({ v: 1 });
    expect(Number((novedades[0] as { n: string | number }).n)).toBe(125);
    const [estado] = await vieja.database.run({
      sql: `SELECT version FROM mantenedor_config.config_estado`,
      json: true,
    });
    expect(Number((estado[0] as { version: string | number }).version)).toBe(3); // 1 + dos corridas
  });
});

describe('sembrar de nuevo no vuelve a crear las eliminadas', () => {
  it('una base nueva no trae ninguna restricción eliminada', async () => {
    const b = await crearBaseTemporal();
    try {
      await sembrarDefiniciones(b.database);
      const [filas] = await b.database.run({
        sql: `SELECT COUNT(*) AS n FROM mantenedor_config.filtro WHERE eliminado = true`,
        json: true,
      });
      expect(Number((filas[0] as { n: string | number }).n)).toBe(0);
    } finally {
      await b.borrar();
    }
  });
});

import type { Database } from '@google-cloud/spanner';
import { tablasBice } from '../seed/bice.ts';
import {
  construirPropuesta,
  type ColumnaMetadata,
  type ExcepcionEntrada,
  type FiltroEntrada,
  type ParametroEntrada,
  type Propuesta,
} from '../seed/propuesta.ts';

const S = 'mantenedor_propuesta';
const TS = (columna: string) => `FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E*SZ', ${columna}, 'UTC')`;

/** Fecha de hoy en America/Santiago, 'AAAA-MM-DD'. */
export function hoySantiago(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(ahora);
}

async function filas<T>(base: Database, sql: string): Promise<T[]> {
  const [r] = await base.run({ sql, json: true });
  return r as T[];
}

/**
 * Publica la configuración vigente del mantenedor en el schema `mantenedor_propuesta`: carga la metadata de los
 * tablones si falta y reescribe reglas, condiciones, novedades, excepciones, parámetros y control.
 * En local se reescribe entero en cada corrida; el sistema real agregaría una versión nueva por cambio.
 */
export async function publicarPropuesta(base: Database, hoy: string = hoySantiago()): Promise<Propuesta> {
  const metadataBice = tablasBice()[0]?.filas ?? [];
  const existentes = await filas<{ t: string; c: string }>(
    base,
    `SELECT NOMBRE_TABLA AS t, NOMBRE_COLUMNA AS c FROM ${S}.METADATA_TABLONES_ORIGINACION`,
  );
  const ya = new Set(existentes.map((e) => `${e.t}.${e.c}`));
  const faltantes = metadataBice.filter((m) => !ya.has(`${String(m['NOMBRE_TABLA'])}.${String(m['NOMBRE_COLUMNA'])}`));
  if (faltantes.length > 0) {
    await base.runTransactionAsync(async (tx) => {
      tx.insert(`${S}.METADATA_TABLONES_ORIGINACION`, faltantes);
      await tx.commit();
    });
  }

  const metadata = await filas<ColumnaMetadata>(
    base,
    `SELECT NOMBRE_TABLA, NOMBRE_COLUMNA, TIPO_DATO_BQ FROM ${S}.METADATA_TABLONES_ORIGINACION`,
  );
  const filtros = (
    await filas<Omit<FiltroEntrada, 'definicion' | 'valor'> & { definicion: string; valor: string }>(
      base,
      `SELECT id, etapa, grupo, nombre, codigos, tipo, TO_JSON_STRING(definicion) AS definicion, activo,
              TO_JSON_STRING(valor) AS valor, version, actualizado_por AS actualizadoPor,
              ${TS('actualizado_en')} AS actualizadoEn
       FROM filtro WHERE NOT eliminado ORDER BY etapa, orden`,
    )
  ).map((f) => ({
    ...f,
    definicion: JSON.parse(f.definicion) as Record<string, unknown>,
    valor: JSON.parse(f.valor) as Record<string, unknown>,
  }));
  const parametros = (
    await filas<Omit<ParametroEntrada, 'valor'> & { valor: string }>(
      base,
      `SELECT id, TO_JSON_STRING(valor) AS valor, actualizado_por AS actualizadoPor, ${TS('actualizado_en')} AS actualizadoEn
       FROM parametro_proceso`,
    )
  ).map((p) => ({ ...p, valor: JSON.parse(p.valor) as Record<string, unknown> }));
  const excepciones = await filas<ExcepcionEntrada>(
    base,
    `SELECT rut, tipo, motivo, CAST(vigente_hasta AS STRING) AS vigenteHasta, actualizado_por AS actualizadoPor,
            ${TS('actualizado_en')} AS actualizadoEn
     FROM excepcion_rut`,
  );

  const propuesta = construirPropuesta({ filtros, parametros, excepciones, metadata, hoy });

  await base.runTransactionAsync(async (tx) => {
    // Borrar las reglas borra sus condiciones (INTERLEAVE ... ON DELETE CASCADE).
    for (const tabla of [
      'MANTENEDOR_REGLAS_FILTRO',
      'MANTENEDOR_NOVEDADES_FILTRO',
      'MANTENEDOR_EXCEPCION_RUT',
      'MANTENEDOR_PARAMETROS_PROCESO',
      'MANTENEDOR_CONTROL_PAUSA',
    ]) {
      await tx.runUpdate({ sql: `DELETE FROM ${S}.${tabla} WHERE TRUE` });
    }
    const insertar = (tabla: string, datos: Array<Record<string, unknown>>) => {
      if (datos.length > 0) tx.insert(`${S}.${tabla}`, datos);
    };
    insertar('MANTENEDOR_REGLAS_FILTRO', propuesta.reglas);
    insertar('MANTENEDOR_REGLAS_CONDICION', propuesta.condiciones);
    insertar('MANTENEDOR_NOVEDADES_FILTRO', propuesta.novedades);
    insertar('MANTENEDOR_EXCEPCION_RUT', propuesta.excepciones);
    insertar('MANTENEDOR_PARAMETROS_PROCESO', propuesta.parametros);
    insertar('MANTENEDOR_CONTROL_PAUSA', propuesta.control);
    await tx.commit();
  });

  return propuesta;
}

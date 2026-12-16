import type { Database } from '@google-cloud/spanner';
import {
  construirPropuesta,
  hoyISO,
  type ColumnaMetadata,
  type ExcepcionPublicable,
  type Propuesta,
} from '@originacion/contracts';
import { tablasBice } from '../seed/bice.ts';
import { itemConfigDe, type FilaItem } from '../seed/items.ts';
import type { OpcionesPublicacion } from './cliente.ts';
import { guardarFiltroSql } from './filtro-sql.ts';

const TS = (columna: string) => `FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E*SZ', ${columna}, 'UTC')`;

async function filas<T>(base: Database, sql: string): Promise<T[]> {
  const [r] = await base.run({ sql, json: true });
  return r as T[];
}

/**
 * Publica la configuración vigente del mantenedor en el schema de publicación (`PUBLICACION_SCHEMA`): carga la metadata de los
 * tablones si falta y reescribe reglas, condiciones, novedades, excepciones, parámetros y control, y deja el WHERE al día en `MANTENEDOR_FILTRO_SQL`.
 * En local se reescribe entero en cada corrida; el sistema real agregaría una versión nueva por cambio.
 */
export async function publicarPropuesta(
  base: Database,
  opciones: OpcionesPublicacion,
  hoy: string = hoyISO(new Date()),
): Promise<Propuesta> {
  const S = opciones.schema;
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
  const columnasItem = (extra: string) =>
    `SELECT id, nombre, codigos, tipo, TO_JSON_STRING(definicion) AS definicion, orden, TO_JSON_STRING(valor) AS valor,
            version, actualizado_por AS actualizadoPor, actualizado_nombre AS actualizadoNombre,
            ${TS('actualizado_en')} AS actualizadoEn${extra}`;
  type FilaLeida = Omit<FilaItem, 'definicion' | 'valor'> & { definicion: string; valor: string };
  const aItem = (f: FilaLeida) =>
    itemConfigDe({
      ...f,
      definicion: JSON.parse(f.definicion) as Record<string, unknown>,
      valor: JSON.parse(f.valor) as Record<string, unknown>,
    });
  const filtros = (
    await filas<FilaLeida>(
      base,
      `${columnasItem(', etapa, grupo, activo')} FROM mantenedor_config.filtro WHERE NOT eliminado ORDER BY etapa, orden`,
    )
  ).map(aItem);
  const parametros = (await filas<FilaLeida>(base, `${columnasItem('')} FROM mantenedor_config.parametro_proceso`)).map(
    aItem,
  );
  const excepciones = await filas<ExcepcionPublicable>(
    base,
    `SELECT rut, tipo, motivo, CAST(vigente_hasta AS STRING) AS vigenteHasta, actualizado_por AS actualizadoPor,
            ${TS('actualizado_en')} AS actualizadoEn
     FROM mantenedor_config.excepcion_rut`,
  );

  const propuesta = construirPropuesta({
    filtros,
    parametros,
    excepciones,
    metadata,
    hoy,
    incluir: { excepciones: opciones.excepciones },
  });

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

  // El WHERE de lo recién publicado queda en MANTENEDOR_FILTRO_SQL, como en cada guardado de la API.
  await guardarFiltroSql(base, S, hoy, 'db:propuesta');

  return propuesta;
}

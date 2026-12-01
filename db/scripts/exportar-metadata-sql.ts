import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tablasBice } from '../seed/bice.ts';
import { literalString, MAX_FILAS_POR_SENTENCIA } from './exportar-sql.ts';
import { log } from './cliente.ts';

/**
 * Genera `db/seed/sql/metadata-tablones.sql`: INSERT OR UPDATE de `METADATA_TABLONES_ORIGINACION`
 * para los schemas `mantenedor` y `mantenedor_propuesta`, en GoogleSQL de Spanner.
 * Fuente: `db/seed/bice/mantenedor.METADATA_TABLONES_ORIGINACION.json`, leído con `tablasBice()`.
 * Uso: `npm run db:metadata-sql`.
 */

export const SCHEMAS_METADATA = ['mantenedor', 'mantenedor_propuesta'] as const;
const TABLA = 'METADATA_TABLONES_ORIGINACION';
const COLUMNAS = [
  'NOMBRE_TABLA',
  'NOMBRE_COLUMNA',
  'POSICION',
  'TIPO_DATO_BQ',
  'ES_ANULABLE',
  'DESCRIPCION_COLUMNA',
  'FECHA_CARGA',
] as const;

export const rutaSalidaMetadata = resolve(import.meta.dirname, '..', 'seed', 'sql', 'metadata-tablones.sql');

function texto(valor: unknown): string {
  return valor === null || valor === undefined ? 'NULL' : literalString(String(valor));
}

function numero(valor: unknown): string {
  return valor === null || valor === undefined ? 'NULL' : String(Number(valor));
}

function booleano(valor: unknown): string {
  if (valor === null || valor === undefined) return 'NULL';
  return valor === true || String(valor).toLowerCase() === 'true' ? 'true' : 'false';
}

function marcaDeTiempo(valor: unknown): string {
  return valor === null || valor === undefined ? 'NULL' : `TIMESTAMP ${literalString(String(valor))}`;
}

function comparar(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Fila SQL `(v1, v2, ...)` en el orden de COLUMNAS. */
function filaSql(fila: Record<string, unknown>): string {
  return `(${[
    texto(fila['NOMBRE_TABLA']),
    texto(fila['NOMBRE_COLUMNA']),
    numero(fila['POSICION']),
    texto(fila['TIPO_DATO_BQ']),
    booleano(fila['ES_ANULABLE']),
    texto(fila['DESCRIPCION_COLUMNA']),
    marcaDeTiempo(fila['FECHA_CARGA']),
  ].join(', ')})`;
}

/**
 * Genera el contenido completo del archivo SQL a partir de las filas de la metadata
 * (las que entrega `tablasBice()`). Es pura: la misma entrada produce siempre el mismo texto.
 */
export function generarSqlMetadata(filas: Array<Record<string, unknown>>): string {
  const ordenadas = [...filas].sort(
    (a, b) =>
      comparar(String(a['NOMBRE_TABLA']), String(b['NOMBRE_TABLA'])) || Number(a['POSICION']) - Number(b['POSICION']),
  );
  const cabecera = [
    `-- Seed de la tabla ${TABLA} (metadata de los tablones de Originación).`,
    '-- Origen: db/seed/bice/mantenedor.METADATA_TABLONES_ORIGINACION.json (exportación del Spanner de BICE, development).',
    `-- Filas: ${ordenadas.length} por schema, ${ordenadas.length * SCHEMAS_METADATA.length} en total.`,
    '-- Schemas: mantenedor y mantenedor_propuesta.',
    '-- Generado con `npm run db:metadata-sql`; no editar a mano.',
    '',
  ];

  const sentencias: string[] = [];
  for (const schema of SCHEMAS_METADATA) {
    sentencias.push(`-- Schema ${schema}`);
    for (let i = 0; i < ordenadas.length; i += MAX_FILAS_POR_SENTENCIA) {
      const lote = ordenadas.slice(i, i + MAX_FILAS_POR_SENTENCIA);
      const filasSql = lote.map(filaSql).join(',\n');
      sentencias.push(`INSERT OR UPDATE INTO ${schema}.${TABLA} (${COLUMNAS.join(', ')}) VALUES\n${filasSql};\n`);
    }
  }

  return `${cabecera.join('\n')}\n${sentencias.join('\n')}`;
}

function main(): void {
  const metadata = tablasBice().find((t) => t.tabla === `mantenedor.${TABLA}`);
  if (!metadata) throw new Error(`No se encontró mantenedor.${TABLA} en los datos de BICE.`);
  mkdirSync(dirname(rutaSalidaMetadata), { recursive: true });
  writeFileSync(rutaSalidaMetadata, generarSqlMetadata(metadata.filas));
  log(`metadata-tablones.sql: ${metadata.filas.length} filas por schema (${SCHEMAS_METADATA.join(', ')}).`);
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  try {
    main();
  } catch (error: unknown) {
    log(`Falló la generación: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

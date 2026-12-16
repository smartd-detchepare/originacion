import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { FILTROS, PARAMETROS, PROCESO, type FiltroSemilla, type ParametroSemilla } from '../seed/definiciones.ts';
import { literalString, MAX_FILAS_POR_SENTENCIA } from './exportar-sql.ts';
import { log } from './cliente.ts';

/**
 * Genera `db/seed/sql/definiciones.sql`: INSERT OR IGNORE de `filtro`, `parametro_proceso` y `config_estado`
 * en GoogleSQL de Spanner, para cargarlos sin Node (por ejemplo en Spanner Studio).
 * Fuente: `db/seed/definiciones.ts`. El seed (`sembrarDefiniciones`) ejecuta estas mismas sentencias.
 * Uso: `npm run db:definiciones-sql`.
 */

export const rutaSalidaDefiniciones = resolve(import.meta.dirname, '..', 'seed', 'sql', 'definiciones.sql');

const CARGA = { por: 'carga-inicial', nombre: 'Carga inicial' };
export const COLUMNAS_FILTRO = [
  'id',
  'etapa',
  'grupo',
  'nombre',
  'codigos',
  'tipo',
  'definicion',
  'orden',
  'activo',
  'valor',
  'version',
  'actualizado_por',
  'actualizado_nombre',
  'actualizado_en',
  'eliminado',
] as const;
const COLUMNAS_PARAMETRO = [
  'id',
  'nombre',
  'codigos',
  'tipo',
  'definicion',
  'orden',
  'valor',
  'version',
  'actualizado_por',
  'actualizado_nombre',
  'actualizado_en',
] as const;

export const arreglo = (valores: string[]): string => `[${valores.map(literalString).join(', ')}]`;
export const json = (valor: unknown): string => `JSON ${literalString(JSON.stringify(valor))}`;

export function filaFiltro(f: FiltroSemilla): string {
  return `(${[
    literalString(f.id),
    literalString(f.etapa),
    literalString(f.grupo),
    literalString(f.nombre),
    arreglo(f.codigos),
    literalString(f.tipo),
    json(f.definicion),
    String(f.orden),
    f.activo ? 'true' : 'false',
    json(f.valor),
    '1',
    literalString(CARGA.por),
    literalString(CARGA.nombre),
    'PENDING_COMMIT_TIMESTAMP()',
    'false',
  ].join(', ')})`;
}

function filaParametro(p: ParametroSemilla): string {
  return `(${[
    literalString(p.id),
    literalString(p.nombre),
    arreglo(p.codigos),
    literalString(p.tipo),
    json(p.definicion),
    String(p.orden),
    json(p.valor),
    '1',
    literalString(CARGA.por),
    literalString(CARGA.nombre),
    'PENDING_COMMIT_TIMESTAMP()',
  ].join(', ')})`;
}

export function insertar(tabla: string, columnas: readonly string[], filas: string[]): string[] {
  const sentencias: string[] = [];
  for (let i = 0; i < filas.length; i += MAX_FILAS_POR_SENTENCIA) {
    const lote = filas.slice(i, i + MAX_FILAS_POR_SENTENCIA);
    sentencias.push(
      `INSERT OR IGNORE INTO mantenedor_config.${tabla} (${columnas.join(', ')}) VALUES\n${lote.join(',\n')};\n`,
    );
  }
  return sentencias;
}

/** Contenido completo del archivo SQL. Es pura: la misma fuente produce siempre el mismo texto. */
export function generarSqlDefiniciones(): string {
  const parametros = [...PARAMETROS, PROCESO];
  const cabecera = [
    '-- Seed de definiciones: filtros, parámetros del proceso y estado de configuración.',
    '-- Origen: db/seed/definiciones.ts.',
    `-- Filas: filtro ${FILTROS.length}, parametro_proceso ${parametros.length}, config_estado 1.`,
    '-- Generado con `npm run db:definiciones-sql`; no editar a mano.',
    '-- ADVERTENCIA: no reemplaza lo que ya existe. Usa INSERT OR IGNORE: solo inserta las filas cuya clave',
    '-- primaria falta, así que volver a correrlo no pisa lo que editaron los analistas.',
    '-- Se corre después de 01-ddl.sql. Los usuarios de demo no van aquí (son del login simulado).',
    '',
  ];
  const sentencias = [
    '-- filtro',
    ...insertar('filtro', COLUMNAS_FILTRO, FILTROS.map(filaFiltro)),
    '-- parametro_proceso',
    ...insertar('parametro_proceso', COLUMNAS_PARAMETRO, parametros.map(filaParametro)),
    '-- config_estado',
    `INSERT OR IGNORE INTO mantenedor_config.config_estado (id, version, actualizado_en) VALUES\n('global', 1, PENDING_COMMIT_TIMESTAMP());\n`,
  ];
  return `${cabecera.join('\n')}\n${sentencias.join('\n')}`;
}

function main(): void {
  mkdirSync(dirname(rutaSalidaDefiniciones), { recursive: true });
  writeFileSync(rutaSalidaDefiniciones, generarSqlDefiniciones());
  log(`definiciones.sql: ${FILTROS.length} filtros, ${PARAMETROS.length + 1} parámetros, 1 config_estado.`);
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  try {
    main();
  } catch (error: unknown) {
    log(`Falló la generación: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

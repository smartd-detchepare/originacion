import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { FILTROS, type FiltroSemilla } from '../seed/definiciones.ts';
import { arreglo, filaFiltro, insertar, json, COLUMNAS_FILTRO } from './exportar-definiciones-sql.ts';
import { literalString } from './exportar-sql.ts';
import { log } from './cliente.ts';

/**
 * Genera `db/seed/sql/ajuste-restricciones-fase-15.sql`: lleva una base con datos de la lista anterior de
 * restricciones (30) a la lista final del doc 18 (16). Las migraciones son solo DDL y el seed de definiciones usa
 * INSERT OR IGNORE, así que no cambian lo que ya existe; este SQL sí. Se puede correr más de una vez.
 * Fuente: `db/seed/definiciones.ts`. Uso: `npm run db:ajuste-fase-15-sql`.
 */

export const rutaSalidaAjuste = resolve(import.meta.dirname, '..', 'seed', 'sql', 'ajuste-restricciones-fase-15.sql');

const AJUSTE = { por: 'ajuste-fase-15', nombre: 'Ajuste fase 15' };

/** Restricciones que existían antes de la fase 15 y que salen (`eliminado = true`). Doc 18. */
export const RESTRICCIONES_ELIMINADAS = [
  'r_renta_vig',
  'r_sobregiro',
  'r_prot_int',
  'r_tc_onb',
  'r_reserva',
  'r_pep',
  'r_compliance',
  'r_bloq_com',
  'r_cesante',
  'r_beneficio',
  'r_casa_com',
  'r_fallecido',
  'r_extranjero',
  'r_edad',
  'r_uso_linea',
  'r_antig_cmf',
] as const;

/** Restricciones nuevas de la fase 15: no existían en la carga anterior. */
export const RESTRICCIONES_NUEVAS = ['r_venc_ind_sem', 'r_cast_ind_sem'] as const;

const AUDITORIA = `version = version + 1, actualizado_por = ${literalString(AJUSTE.por)}, actualizado_nombre = ${literalString(AJUSTE.nombre)}, actualizado_en = PENDING_COMMIT_TIMESTAMP()`;

function actualizar(f: FiltroSemilla): string {
  return [
    `UPDATE mantenedor_config.filtro SET nombre = ${literalString(f.nombre)}, grupo = ${literalString(f.grupo)}, codigos = ${arreglo(f.codigos)},`,
    `  tipo = ${literalString(f.tipo)}, definicion = ${json(f.definicion)}, orden = ${f.orden},`,
    `  activo = ${f.activo ? 'true' : 'false'}, valor = ${json(f.valor)}, ${AUDITORIA}, eliminado = false`,
    `WHERE id = ${literalString(f.id)};`,
    '',
  ].join('\n');
}

/** Contenido completo del archivo SQL. Es pura: la misma fuente produce siempre el mismo texto. */
export function generarSqlAjusteFase15(): string {
  const finales = FILTROS.filter((f) => f.etapa === 'RESTRICCION');
  const nuevas = finales.filter((f) => (RESTRICCIONES_NUEVAS as readonly string[]).includes(f.id));
  const existentes = finales.filter((f) => !(RESTRICCIONES_NUEVAS as readonly string[]).includes(f.id));
  const ids = RESTRICCIONES_ELIMINADAS.map((id) => literalString(id)).join(', ');
  const cabecera = [
    '-- Ajuste de la fase 15 (doc 18): restricciones finales. Lleva una base con datos a la lista final de 16.',
    '-- Origen: db/seed/definiciones.ts. Generado con `npm run db:ajuste-fase-15-sql`; no editar a mano.',
    `-- Hace: actualiza ${existentes.length} restricciones que se mantienen, inserta ${nuevas.length} nuevas, marca ${RESTRICCIONES_ELIMINADAS.length} como eliminadas y sube la versión de config_estado.`,
    `-- ADVERTENCIA: PISA el valor y la definición de las ${existentes.length} reglas que se mantienen (nombre, grupo, códigos,`,
    '-- tipo, definición, orden, activo y valor vuelven a los de la lista final), incluido lo que editaron los analistas.',
    '-- Se puede correr más de una vez: el resultado es el mismo (cada corrida sube las versiones).',
    '-- En Spanner Studio cada sentencia debe correr por separado (en su propia transacción). No escribe filas en `auditoria`.',
    '-- Después de correrlo, republicar la propuesta (db/scripts/publicar-propuesta.ts).',
    '',
  ];
  const sentencias = [
    '-- Restricciones que se mantienen',
    ...existentes.map(actualizar),
    '-- Restricciones nuevas',
    ...insertar('filtro', COLUMNAS_FILTRO, nuevas.map(filaFiltro)),
    '-- Restricciones eliminadas',
    `UPDATE mantenedor_config.filtro SET eliminado = true, ${AUDITORIA}\nWHERE id IN (${ids}) AND eliminado = false;\n`,
    '-- config_estado',
    `UPDATE mantenedor_config.config_estado SET version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP()\nWHERE id = 'global';\n`,
  ];
  return `${cabecera.join('\n')}\n${sentencias.join('\n')}`;
}

function main(): void {
  mkdirSync(dirname(rutaSalidaAjuste), { recursive: true });
  writeFileSync(rutaSalidaAjuste, generarSqlAjusteFase15());
  log(`ajuste-restricciones-fase-15.sql: ${FILTROS.filter((f) => f.etapa === 'RESTRICCION').length} restricciones.`);
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  try {
    main();
  } catch (error: unknown) {
    log(`Falló la generación: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

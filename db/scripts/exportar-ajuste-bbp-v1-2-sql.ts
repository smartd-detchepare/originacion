import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { FILTROS, type FiltroSemilla } from '../seed/definiciones.ts';
import { arreglo, filaFiltro, insertar, json, COLUMNAS_FILTRO } from './exportar-definiciones-sql.ts';
import { literalString } from './exportar-sql.ts';
import { log } from './cliente.ts';

/**
 * Genera `db/seed/sql/ajuste-bbp-v1-2.sql`: lleva una base con datos de la carga del BBP v1.1 al BBP v1.2
 * (`docs/plan/19-bbp-v1-2.md`). Las migraciones son solo DDL y el seed de definiciones usa INSERT OR IGNORE, así que no
 * cambian lo que ya existe; este SQL sí. Se puede correr más de una vez.
 * - Restricciones: nombre y definición (nombres del BBP y `elegirColumnas` en 4). Aparte, los `codigos` dejan
 *   `r_renta_min` en `RTA_FINAL_MONTO` (tabla RENTA, confirmado por BICE el 16-12) aunque la base haya pasado por la
 *   fase 15, que la dejó en `RENTA_FINAL`. No toca `valor` ni `activo`.
 * - Novedades: definición y orden de las que cambian, inserta las nuevas y da de baja las que el BBP quitó.
 * Fuente: `db/seed/definiciones.ts`. Uso: `npm run db:ajuste-bbp-v1-2-sql`.
 */

export const rutaSalidaAjusteBbp12 = resolve(import.meta.dirname, '..', 'seed', 'sql', 'ajuste-bbp-v1-2.sql');

const AJUSTE = { por: 'ajuste-bbp-v1-2', nombre: 'Ajuste BBP v1.2' };

/** Novedades que el BBP v1.2 quita (`eliminado = true`, como la fase 15 con las restricciones). */
export const NOVEDADES_ELIMINADAS = ['n_PAU_REN_LIQ_UF', 'n_SEGMENTO', 'n_RTA_FINAL_TIPO'] as const;

/** Novedades nuevas de COMERCIAL y RENTA que sí están en la metadata (las del diccionario adicional se suman aparte). */
export const NOVEDADES_NUEVAS_EN_METADATA = [
  'n_FUNCIONARIO_GRUPO',
  'n_SEGMENTO_QP',
  'n_PATRIMONIO',
  'n_RTA_EVAL_1_6_MONTO',
] as const;

/** Novedades que se mantienen y cambian su regla, su detalle o su posición (los dos grupos que el BBP reordena y Banco). */
export const NOVEDADES_ACTUALIZADAS = [
  'n_BCO_DEU_CON_CUO',
  'n_BCO_DEU_CON_TAR_P',
  'n_BCO_DEU_CON_TAR_D',
  'n_BCO_DEU_CON_LIN',
  'n_TIPO_RENTA',
  'n_CUPO_NACIONAL',
  'n_CUPO_INTERNAC',
  'n_CUPO_LINEA_CREDITO',
  'n_RENTA_PAS',
  'n_RTA_DIGITAL_1_6_MONTO',
  'n_RTA_FINAL_MONTO',
  'n_RTA_SIMUL_RENTA',
] as const;

const AUDITORIA = `version = version + 1, actualizado_por = ${literalString(AJUSTE.por)}, actualizado_nombre = ${literalString(AJUSTE.nombre)}, actualizado_en = PENDING_COMMIT_TIMESTAMP()`;

const esNueva = (f: FiltroSemilla): boolean =>
  f.etapa === 'NOVEDAD' &&
  (f.grupo === 'ADICIONAL' || (NOVEDADES_NUEVAS_EN_METADATA as readonly string[]).includes(f.id));

function actualizarRestriccion(f: FiltroSemilla): string {
  return [
    `UPDATE mantenedor_config.filtro SET nombre = ${literalString(f.nombre)}, definicion = ${json(f.definicion)}, ${AUDITORIA}`,
    `WHERE id = ${literalString(f.id)} AND etapa = 'RESTRICCION';`,
    '',
  ].join('\n');
}

/** `r_renta_min` pasa a `RTA_FINAL_MONTO`. Solo esa fila: en las demás `codigos` ya coincide con la semilla y no se toca. */
function actualizarColumnaRenta(f: FiltroSemilla): string {
  return [
    `UPDATE mantenedor_config.filtro SET codigos = ${arreglo(f.codigos)}, ${AUDITORIA}`,
    `WHERE id = 'r_renta_min' AND etapa = 'RESTRICCION';`,
    '',
  ].join('\n');
}

function actualizarNovedad(f: FiltroSemilla): string {
  return [
    `UPDATE mantenedor_config.filtro SET definicion = ${json(f.definicion)}, orden = ${f.orden}, ${AUDITORIA}`,
    `WHERE id = ${literalString(f.id)} AND etapa = 'NOVEDAD';`,
    '',
  ].join('\n');
}

/** Contenido completo del archivo SQL. Es pura: la misma fuente produce siempre el mismo texto. */
export function generarSqlAjusteBbp12(): string {
  const restricciones = FILTROS.filter((f) => f.etapa === 'RESTRICCION');
  const renta = restricciones.find((f) => f.id === 'r_renta_min');
  if (!renta) throw new Error('Falta r_renta_min en db/seed/definiciones.ts');
  const actualizadas = FILTROS.filter((f) => (NOVEDADES_ACTUALIZADAS as readonly string[]).includes(f.id));
  const nuevas = FILTROS.filter(esNueva);
  const ids = NOVEDADES_ELIMINADAS.map((id) => literalString(id)).join(', ');
  const cabecera = [
    '-- Ajuste BBP v1.2 (11-12-2026): nombres de restricciones, columnas elegibles y novedades. Lleva una base con datos a la carga actual.',
    '-- Origen: db/seed/definiciones.ts. Generado con `npm run db:ajuste-bbp-v1-2-sql`; no editar a mano.',
    `-- Hace: cambia nombre y definición de ${restricciones.length} restricciones (y la columna de Nivel de Renta), cambia definición y orden de ${actualizadas.length} novedades,`,
    `-- inserta ${nuevas.length} novedades nuevas, da de baja ${NOVEDADES_ELIMINADAS.length} y sube la versión de config_estado.`,
    '-- No toca `valor` ni `activo` de lo que ya existe (lo que editaron los analistas se conserva).',
    '-- Se puede correr más de una vez: el resultado es el mismo (cada corrida sube las versiones de las filas que actualiza).',
    '-- En Spanner Studio cada sentencia debe correr por separado (en su propia transacción). No escribe filas en `auditoria`.',
    '-- Después de correrlo, republicar la propuesta (db/scripts/publicar-propuesta.ts).',
    '',
  ];
  const sentencias = [
    '-- Restricciones: nombre del BBP y columnas elegibles',
    ...restricciones.map(actualizarRestriccion),
    '-- Nivel de Renta: el campo de renta es RENTA.RTA_FINAL_MONTO (BICE, 16-12)',
    actualizarColumnaRenta(renta),
    '-- Novedades que cambian',
    ...actualizadas.map(actualizarNovedad),
    '-- Novedades nuevas',
    ...insertar('filtro', COLUMNAS_FILTRO, nuevas.map(filaFiltro)),
    '-- Novedades que salen',
    `UPDATE mantenedor_config.filtro SET eliminado = true, ${AUDITORIA}\nWHERE id IN (${ids}) AND etapa = 'NOVEDAD' AND eliminado = false;\n`,
    '-- config_estado',
    `UPDATE mantenedor_config.config_estado SET version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP()\nWHERE id = 'global';\n`,
  ];
  return `${cabecera.join('\n')}\n${sentencias.join('\n')}`;
}

function main(): void {
  mkdirSync(dirname(rutaSalidaAjusteBbp12), { recursive: true });
  writeFileSync(rutaSalidaAjusteBbp12, generarSqlAjusteBbp12());
  log(
    `ajuste-bbp-v1-2.sql: ${FILTROS.filter((f) => f.etapa === 'RESTRICCION').length} restricciones, ${NOVEDADES_ACTUALIZADAS.length} novedades actualizadas, ${FILTROS.filter(esNueva).length} nuevas, ${NOVEDADES_ELIMINADAS.length} bajas.`,
  );
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  try {
    main();
  } catch (error: unknown) {
    log(`Falló la generación: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

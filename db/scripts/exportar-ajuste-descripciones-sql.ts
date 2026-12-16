import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { FILTROS } from '../seed/definiciones.ts';
import { json } from './exportar-definiciones-sql.ts';
import { literalString } from './exportar-sql.ts';
import { log } from './cliente.ts';

/**
 * Genera `db/seed/sql/ajuste-descripciones-restricciones.sql`: lleva las descripciones (`definicion.desc`) de las 16
 * restricciones a una base que ya tiene datos. El seed usa INSERT OR IGNORE, así que no las cambia por sí solo.
 * Solo toca `definicion` (la app nunca la escribe): no toca `activo` ni `valor`, que son de los analistas.
 * Fuente: `db/seed/definiciones.ts`. Uso: `npm run db:ajuste-descripciones-sql`.
 */

export const rutaSalidaAjusteDescripciones = resolve(
  import.meta.dirname,
  '..',
  'seed',
  'sql',
  'ajuste-descripciones-restricciones.sql',
);

const AJUSTE = { por: 'ajuste-descripciones', nombre: 'Ajuste de descripciones' };

/** Contenido completo del archivo SQL. Es pura: la misma fuente produce siempre el mismo texto. */
export function generarSqlAjusteDescripciones(): string {
  const restricciones = FILTROS.filter((f) => f.etapa === 'RESTRICCION');
  const cabecera = [
    '-- Ajuste de descripciones (T15.6): actualiza la descripción de las restricciones en una base con datos.',
    '-- Origen: db/seed/definiciones.ts. Generado con `npm run db:ajuste-descripciones-sql`; no editar a mano.',
    `-- Hace: reemplaza \`definicion\` de ${restricciones.length} restricciones y sube la versión de cada una y la de config_estado.`,
    '-- No toca `activo` ni `valor` (lo que editaron los analistas se conserva).',
    '-- En Spanner Studio se corre una sentencia por transacción (cada una por separado). No escribe filas en `auditoria`.',
    '-- Se puede correr más de una vez: el resultado es el mismo (cada corrida sube las versiones).',
    '-- Después de correrlo, republicar la propuesta (db/scripts/publicar-propuesta.ts).',
    '',
  ];
  const sentencias = [
    ...restricciones.map((f) =>
      [
        `UPDATE mantenedor_config.filtro SET definicion = ${json(f.definicion)}, version = version + 1, actualizado_por = ${literalString(AJUSTE.por)}, actualizado_nombre = ${literalString(AJUSTE.nombre)}, actualizado_en = PENDING_COMMIT_TIMESTAMP()`,
        `WHERE id = ${literalString(f.id)} AND etapa = 'RESTRICCION';`,
        '',
      ].join('\n'),
    ),
    '-- config_estado',
    `UPDATE mantenedor_config.config_estado SET version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP()\nWHERE id = 'global';\n`,
  ];
  return `${cabecera.join('\n')}\n${sentencias.join('\n')}`;
}

function main(): void {
  mkdirSync(dirname(rutaSalidaAjusteDescripciones), { recursive: true });
  writeFileSync(rutaSalidaAjusteDescripciones, generarSqlAjusteDescripciones());
  log(
    `ajuste-descripciones-restricciones.sql: ${FILTROS.filter((f) => f.etapa === 'RESTRICCION').length} restricciones.`,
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

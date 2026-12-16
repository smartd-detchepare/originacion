import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { crearCliente, leerConfiguracion, log } from '../../db/scripts/cliente.ts';

/**
 * Operaciones sobre la base de e2e (`SPANNER_DATABASE`, nunca la de desarrollo):
 * - `borrar`: elimina la base si existe.
 * - `reiniciar`: la deja como recién sembrada (definiciones y demo con ids deterministas, versiones en 1).
 *   El seed con `--reset` ya recarga filtros, parámetros, la metadata de los tablones y las tablas de demo; aquí además se vacían
 *   `config_estado` (para que la versión global vuelva a 1) y `presencia`.
 */

const raiz = resolve(import.meta.dirname, '..', '..');
const accion = process.argv[2];
const config = leerConfiguracion();

if (!config.base.endsWith('-e2e')) {
  log(`Rechazado: la base '${config.base}' no es de e2e (debe terminar en '-e2e').`);
  process.exit(2);
}

const spanner = crearCliente(config);
try {
  const base = spanner.instance(config.instancia).database(config.base);
  if (accion === 'borrar') {
    const [existe] = await base.exists();
    if (existe) await base.delete();
  } else if (accion === 'reiniciar') {
    await base.runTransactionAsync(async (tx) => {
      await tx.runUpdate({ sql: 'DELETE FROM mantenedor_config.config_estado WHERE TRUE' });
      await tx.runUpdate({ sql: 'DELETE FROM mantenedor_config.presencia WHERE TRUE' });
      await tx.commit();
    });
    await base.close();
    execFileSync(resolve(raiz, 'node_modules', '.bin', 'tsx'), [resolve(raiz, 'db', 'scripts', 'seed.ts'), '--reset'], {
      env: { ...process.env, SEED_DEMO: 'true' },
      stdio: 'ignore',
    });
  } else if (accion === 'consultar') {
    // Solo lectura: un SELECT (o WITH) sin `;`. Escribe las filas como JSON en stdout, nada más.
    const sql = process.argv[3] ?? '';
    if (!/^\s*(SELECT|WITH)\b/i.test(sql) || sql.includes(';')) {
      log('Rechazado: consultar acepta un único SELECT o WITH de solo lectura.');
      process.exitCode = 2;
    } else {
      const [filas] = await base.run({ sql, json: true });
      process.stdout.write(JSON.stringify(filas));
    }
  } else {
    log('Uso: base.ts borrar|reiniciar|consultar <sql>');
    process.exitCode = 2;
  }
} finally {
  spanner.close();
}

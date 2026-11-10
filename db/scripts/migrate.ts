import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Spanner } from '@google-cloud/spanner';
import { carpetaMigraciones, crearCliente, leerConfiguracion, log } from './cliente.ts';

/** Quita comentarios `--` y separa las sentencias DDL por `;`. */
function sentencias(sql: string): string[] {
  return sql
    .split('\n')
    .map((linea) => linea.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const config = leerConfiguracion();
const spanner = crearCliente(config);

try {
  const base = spanner.instance(config.instancia).database(config.base);

  const [tablas] = await base.run({
    sql: `SELECT table_name FROM information_schema.tables WHERE table_schema = '' AND table_name = 'schema_migrations'`,
    json: true,
  });
  const aplicadas = new Set<string>();
  if (tablas.length > 0) {
    const [filas] = await base.run({ sql: 'SELECT version FROM schema_migrations', json: true });
    for (const fila of filas as Array<{ version: string }>) aplicadas.add(fila.version);
  }

  const archivos = readdirSync(carpetaMigraciones)
    .filter((nombre) => /^V\d+__.+\.sql$/.test(nombre))
    .sort();

  let nuevas = 0;
  for (const archivo of archivos) {
    const version = archivo.replace(/\.sql$/, '');
    if (aplicadas.has(version)) {
      log(`= ${version} (ya aplicada)`);
      continue;
    }
    const ddl = sentencias(readFileSync(join(carpetaMigraciones, archivo), 'utf-8'));
    const [operacion] = await base.updateSchema(ddl);
    await operacion.promise();
    await base.table('schema_migrations').insert({ version, aplicada_en: Spanner.COMMIT_TIMESTAMP });
    log(`+ ${version} aplicada (${ddl.length} sentencias)`);
    nuevas++;
  }
  log(nuevas === 0 ? 'Sin migraciones pendientes.' : `${nuevas} migración(es) aplicada(s).`);
  await base.close();
} catch (error) {
  log(`Fallo la migración: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  spanner.close();
}

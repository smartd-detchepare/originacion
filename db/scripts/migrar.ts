import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Spanner, type Database } from '@google-cloud/spanner';

const carpetaPorDefecto = resolve(import.meta.dirname, '..', 'migrations');

/** Quita comentarios `--` y separa las sentencias DDL por `;`. */
export function sentencias(sql: string): string[] {
  return sql
    .split('\n')
    .map((linea) => linea.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export interface ResultadoMigracion {
  aplicadas: string[];
  yaAplicadas: string[];
}

/**
 * Aplica a `base` las migraciones `V###__*.sql` pendientes, en orden, y las registra en `mantenedor_config.schema_migrations`.
 * Es idempotente. No abre ni cierra la base: eso lo hace quien la crea.
 */
export async function migrar(base: Database, carpeta: string = carpetaPorDefecto): Promise<ResultadoMigracion> {
  const [tablas] = await base.run({
    sql: `SELECT table_name FROM information_schema.tables WHERE table_schema = 'mantenedor_config' AND table_name = 'schema_migrations'`,
    json: true,
  });
  const aplicadasPrevias = new Set<string>();
  if (tablas.length > 0) {
    const [filas] = await base.run({ sql: 'SELECT version FROM mantenedor_config.schema_migrations', json: true });
    for (const fila of filas as Array<{ version: string }>) aplicadasPrevias.add(fila.version);
  }

  const archivos = readdirSync(carpeta)
    .filter((nombre) => /^V\d+__.+\.sql$/.test(nombre))
    .sort();

  const resultado: ResultadoMigracion = { aplicadas: [], yaAplicadas: [] };
  for (const archivo of archivos) {
    const version = archivo.replace(/\.sql$/, '');
    if (aplicadasPrevias.has(version)) {
      resultado.yaAplicadas.push(version);
      continue;
    }
    const ddl = sentencias(readFileSync(join(carpeta, archivo), 'utf-8'));
    const [operacion] = await base.updateSchema(ddl);
    await operacion.promise();
    await base.table('mantenedor_config.schema_migrations').insert({ version, aplicada_en: Spanner.COMMIT_TIMESTAMP });
    resultado.aplicadas.push(version);
  }
  return resultado;
}

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { type Database } from '@google-cloud/spanner';
import { carpetaSalida, leerEsquema, nombreCompleto, type Tabla } from './exportar-sql.ts';
import { crearCliente, leerConfiguracion, log } from './cliente.ts';

/**
 * Comprueba en el emulador que los archivos de `entregables/spanner/` funcionan: crea una base temporal,
 * ejecuta 01, 02 y 03 sentencia por sentencia, compara los conteos con la base de origen y borra la temporal.
 * Uso: `npm run db:verificar-sql` (después de `npm run db:exportar-sql`).
 */

/** Separa sentencias de un archivo generado: ignora comentarios `--` de línea completa y corta en líneas que terminan en `;`. */
export function leerSentencias(texto: string): string[] {
  const resultado: string[] = [];
  let actual: string[] = [];
  for (const linea of texto.split('\n')) {
    if (actual.length === 0 && (linea.trim() === '' || linea.startsWith('--'))) continue;
    actual.push(linea);
    if (linea.trimEnd().endsWith(';')) {
      resultado.push(actual.join('\n').trim().replace(/;$/, ''));
      actual = [];
    }
  }
  if (actual.length > 0) throw new Error('Archivo con una sentencia sin `;` final');
  return resultado;
}

function archivosDe(prefijo: string): string[] {
  const num = (n: string): number => Number(/parte-(\d+)/.exec(n)?.[1] ?? 0);
  return readdirSync(carpetaSalida)
    .filter((n) => n.startsWith(prefijo) && n.endsWith('.sql'))
    .sort((a, b) => num(a) - num(b));
}

async function contar(base: Pick<Database, 'run'>, tablas: Tabla[]): Promise<Map<string, number>> {
  const mapa = new Map<string, number>();
  for (const t of tablas) {
    const id = t.schema === '' ? `\`${t.nombre}\`` : `\`${t.schema}\`.\`${t.nombre}\``;
    const [filas] = await base.run({ sql: `SELECT COUNT(*) AS n FROM ${id}`, json: true });
    mapa.set(nombreCompleto(t), Number((filas[0] as { n: string | number }).n));
  }
  return mapa;
}

async function main(): Promise<void> {
  const config = leerConfiguracion();
  const spanner = crearCliente(config);
  const instancia = spanner.instance(config.instancia);
  const nombreTemporal = `verif-sql-${Date.now().toString(36)}`;
  let fallo = false;
  try {
    const origen = instancia.database(config.base);
    const esquema = await leerEsquema(origen);
    const esperado = await contar(origen, esquema);

    const [, creacion] = await instancia.createDatabase(nombreTemporal);
    await creacion.promise();
    const temporal = instancia.database(nombreTemporal);
    log(`Base temporal '${nombreTemporal}' creada.`);

    // DDL: sentencia por sentencia.
    const ddl = leerSentencias(readFileSync(join(carpetaSalida, '01-ddl.sql'), 'utf-8'));
    for (const s of ddl) {
      const [operacion] = await temporal.updateSchema(s);
      await operacion.promise();
    }
    log(`01-ddl.sql: ${ddl.length} sentencias ejecutadas.`);

    // DML: una transacción por sentencia.
    for (const archivo of [...archivosDe('02-datos'), ...archivosDe('03-datos-demo')]) {
      const dml = leerSentencias(readFileSync(join(carpetaSalida, archivo), 'utf-8'));
      for (const sql of dml) {
        await temporal.runTransactionAsync(async (tx) => {
          await tx.runUpdate({ sql });
          await tx.commit();
        });
      }
      log(`${archivo}: ${dml.length} sentencias ejecutadas.`);
    }

    const obtenido = await contar(temporal, esquema);
    let total = 0;
    for (const t of esquema) {
      const id = nombreCompleto(t);
      const a = esperado.get(id);
      const b = obtenido.get(id);
      total += b ?? 0;
      if (a !== b) fallo = true;
      log(`${a === b ? 'OK  ' : 'FALLA'} ${id}: origen ${a}, generado ${b}`);
    }
    log(`Total de filas cargadas: ${total}.`);
    await temporal.delete();
    log(`Base temporal '${nombreTemporal}' borrada.`);
    await origen.close();
  } catch (error) {
    fallo = true;
    log(`Falló la verificación: ${error instanceof Error ? error.message : String(error)}`);
    try {
      await instancia.database(nombreTemporal).delete();
    } catch {
      // la base temporal puede no haberse creado
    }
  } finally {
    spanner.close();
  }
  log(fallo ? 'RESULTADO: FALLÓ' : 'RESULTADO: OK, los conteos coinciden.');
  if (fallo) process.exitCode = 1;
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  await main();
}

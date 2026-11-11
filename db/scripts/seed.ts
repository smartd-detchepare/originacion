import type { Database } from '@google-cloud/spanner';
import { generarDatosDemo } from '../seed/demo.ts';
import { crearCliente, leerConfiguracion, log } from './cliente.ts';
import { sembrarDefiniciones } from './sembrar.ts';

/**
 * Carga las definiciones iniciales (filtros, parámetros y proceso), el catálogo de variables y la fila `config_estado`.
 * Idempotente: inserta solo lo que falta; lo existente no se toca (ni valores ni versiones).
 * `--reset` borra `filtro`, `parametro_proceso` y `variable` antes de cargar.
 *
 * Con `SEED_DEMO=true` carga además los datos de demo (sesiones, cambios, ejecuciones y
 * excepciones). Sus ids son deterministas, así que una segunda corrida no duplica filas;
 * con `--reset` borra también las tablas de demo antes de recargarlas.
 */

const RESET = process.argv.includes('--reset');
const TAMANO_LOTE = 300;
const TABLAS_DEMO = ['auditoria', 'lote_cambio', 'sesion_log', 'ejecucion_proceso', 'excepcion_rut'] as const;

/** Inserta solo las filas cuyo `clave` no existe todavía. Devuelve cuántas insertó. */
async function insertarFaltantes(
  base: Database,
  tabla: string,
  clave: string,
  filas: Array<Record<string, unknown>>,
): Promise<number> {
  const [existentes] = await base.run({ sql: `SELECT ${clave} FROM ${tabla}`, json: true });
  const ids = new Set((existentes as Array<Record<string, unknown>>).map((r) => String(r[clave])));
  const nuevas = filas.filter((f) => !ids.has(String(f[clave])));
  for (let i = 0; i < nuevas.length; i += TAMANO_LOTE) {
    const trozo = nuevas.slice(i, i + TAMANO_LOTE);
    await base.runTransactionAsync(async (tx) => {
      tx.insert(tabla, trozo);
      await tx.commit();
    });
  }
  return nuevas.length;
}

async function cargarDemo(base: Database): Promise<void> {
  if (RESET) {
    await base.runTransactionAsync(async (tx) => {
      for (const tabla of TABLAS_DEMO) await tx.runUpdate({ sql: `DELETE FROM ${tabla} WHERE TRUE` });
      await tx.commit();
    });
  }

  const datos = generarDatosDemo();
  const insertadas = {
    excepcion_rut: await insertarFaltantes(
      base,
      'excepcion_rut',
      'rut',
      datos.excepciones.map((e) => ({ ...e })),
    ),
    sesion_log: await insertarFaltantes(
      base,
      'sesion_log',
      'id',
      datos.sesiones.map((s) => ({ ...s })),
    ),
    lote_cambio: await insertarFaltantes(
      base,
      'lote_cambio',
      'id',
      datos.lotes.map((l) => ({ ...l })),
    ),
    auditoria: await insertarFaltantes(
      base,
      'auditoria',
      'id',
      datos.auditorias.map((a) => ({ ...a })),
    ),
    ejecucion_proceso: await insertarFaltantes(
      base,
      'ejecucion_proceso',
      'id',
      datos.ejecuciones.map((e) => ({ ...e })),
    ),
  };
  log(`Demo (referencia ${datos.fechaReferencia}), filas insertadas:`);
  for (const [tabla, n] of Object.entries(insertadas)) log(`  ${tabla}: ${n}`);
}

const config = leerConfiguracion();
const spanner = crearCliente(config);
const CARGAR_DEMO = process.env['SEED_DEMO'] === 'true';

try {
  const base = spanner.instance(config.instancia).database(config.base);

  const resumen = await sembrarDefiniciones(base, { reset: RESET });

  log(RESET ? 'Modo --reset: tablas de definiciones borradas y recargadas.' : 'Modo incremental.');
  log(`Filtros insertados: ${resumen.filtrosInsertados}`);
  log(`Parámetros y proceso insertados: ${resumen.parametrosInsertados}`);
  log(`Variables insertadas: ${resumen.variablesInsertadas}`);
  log(`config_estado (global) insertada: ${resumen.configInsertada ? 'sí' : 'no'}`);
  if (CARGAR_DEMO) {
    await cargarDemo(base);
  } else {
    log('SEED_DEMO no es true: no se carga demo.');
  }
  await base.close();
} catch (error) {
  log(`Fallo la carga inicial: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  spanner.close();
}

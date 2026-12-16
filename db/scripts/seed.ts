import type { Database } from '@google-cloud/spanner';
import { tablasBice } from '../seed/bice.ts';
import { generarDatosDemo } from '../seed/demo.ts';
import { crearCliente, leerConfiguracion, leerPublicacion, log } from './cliente.ts';
import { publicarPropuesta } from './publicar-propuesta.ts';
import { sembrarDefiniciones } from './sembrar.ts';

/**
 * Carga las definiciones iniciales (filtros, parámetros y proceso), los usuarios de demo (tabla `usuario`), la fila `config_estado`
 * y el schema `mantenedor` con los datos exportados de BICE (`seed/bice/`). Al final publica la configuración en
 * `mantenedor_propuesta` (se reescribe entero en cada corrida).
 * Idempotente: inserta solo lo que falta; lo existente no se toca (ni valores ni versiones).
 * `--reset` borra `filtro` y `parametro_proceso` antes de cargar.
 *
 * Con `SEED_DEMO=true` carga además los datos de demo (sesiones, cambios, ejecuciones y
 * excepciones). Sus ids son deterministas, así que una segunda corrida no duplica filas;
 * con `--reset` borra también las tablas de demo antes de recargarlas.
 */

const RESET = process.argv.includes('--reset');
const TAMANO_LOTE = 300;
const TABLAS_DEMO = ['auditoria', 'lote_cambio', 'sesion_log', 'ejecucion_proceso', 'excepcion_rut'] as const;

/** Inserta en `mantenedor_config.<tabla>` solo las filas cuyo `clave` no existe todavía. Devuelve cuántas insertó. */
async function insertarFaltantes(
  base: Database,
  tabla: string,
  clave: string,
  filas: Array<Record<string, unknown>>,
): Promise<number> {
  const tablaCalificada = `mantenedor_config.${tabla}`;
  const [existentes] = await base.run({ sql: `SELECT ${clave} FROM ${tablaCalificada}`, json: true });
  const ids = new Set((existentes as Array<Record<string, unknown>>).map((r) => String(r[clave])));
  const nuevas = filas.filter((f) => !ids.has(String(f[clave])));
  for (let i = 0; i < nuevas.length; i += TAMANO_LOTE) {
    const trozo = nuevas.slice(i, i + TAMANO_LOTE);
    await base.runTransactionAsync(async (tx) => {
      tx.insert(tablaCalificada, trozo);
      await tx.commit();
    });
  }
  return nuevas.length;
}

/**
 * Carga el schema `mantenedor` con los datos exportados de BICE. Inserta solo las filas cuya clave primaria
 * no existe; con `--reset` vacía las tres tablas antes.
 */
async function cargarBice(base: Database): Promise<void> {
  const tablas = tablasBice();
  if (RESET) {
    await base.runTransactionAsync(async (tx) => {
      for (const { tabla } of tablas) await tx.runUpdate({ sql: `DELETE FROM ${tabla} WHERE TRUE` });
      await tx.commit();
    });
  }
  log('Schema mantenedor (datos de BICE), filas insertadas:');
  for (const { tabla, clave, filas } of tablas) {
    // CAST a texto para comparar con el JSON (un DATE llega como objeto y String() no da 'AAAA-MM-DD').
    const columnas = clave.map((c) => `CAST(${c} AS STRING) AS ${c}`).join(', ');
    const [existentes] = await base.run({ sql: `SELECT ${columnas} FROM ${tabla}`, json: true });
    const llave = (f: Record<string, unknown>): string => clave.map((c) => String(f[c])).join('|');
    const ids = new Set((existentes as Array<Record<string, unknown>>).map(llave));
    const nuevas = filas.filter((f) => !ids.has(llave(f)));
    for (let i = 0; i < nuevas.length; i += TAMANO_LOTE) {
      const trozo = nuevas.slice(i, i + TAMANO_LOTE);
      await base.runTransactionAsync(async (tx) => {
        tx.insert(tabla, trozo);
        await tx.commit();
      });
    }
    log(`  ${tabla}: ${nuevas.length}`);
  }
}

async function cargarDemo(base: Database): Promise<void> {
  if (RESET) {
    await base.runTransactionAsync(async (tx) => {
      for (const tabla of TABLAS_DEMO) await tx.runUpdate({ sql: `DELETE FROM mantenedor_config.${tabla} WHERE TRUE` });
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
  log(`Usuarios insertados: ${resumen.usuariosInsertados}`);
  log(`config_estado (global) insertada: ${resumen.configInsertada ? 'sí' : 'no'}`);
  await cargarBice(base);
  if (CARGAR_DEMO) {
    await cargarDemo(base);
  } else {
    log('SEED_DEMO no es true: no se carga demo.');
  }
  // Al final, porque publica lo que quedó en filtro, parametro_proceso y excepcion_rut (estas vienen del demo).
  const opciones = leerPublicacion();
  const propuesta = await publicarPropuesta(base, opciones);
  log(
    `Schema ${opciones.schema} publicado: ${propuesta.reglas.length} reglas, ${propuesta.condiciones.length} condiciones, ` +
      `${propuesta.novedades.length} novedades (npm run db:propuesta muestra las observaciones).`,
  );
  await base.close();
} catch (error) {
  log(`Fallo la carga inicial: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  spanner.close();
}

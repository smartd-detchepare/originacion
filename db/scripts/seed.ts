import { Spanner, type Database } from '@google-cloud/spanner';
import { FILTROS, PARAMETROS, PROCESO, type FiltroSemilla, type ParametroSemilla } from '../seed/definiciones.ts';
import { generarDatosDemo } from '../seed/demo.ts';
import { crearCliente, leerConfiguracion, log } from './cliente.ts';

/**
 * Carga las definiciones iniciales (filtros, parámetros y proceso) y la fila `config_estado`.
 * Idempotente: inserta solo lo que falta; lo existente no se toca (ni valores ni versiones).
 * `--reset` borra `filtro` y `parametro_proceso` antes de cargar.
 *
 * Con `SEED_DEMO=true` carga además los datos de demo (sesiones, cambios, ejecuciones y
 * excepciones). Sus ids son deterministas, así que una segunda corrida no duplica filas;
 * con `--reset` borra también las tablas de demo antes de recargarlas.
 */

const RESET = process.argv.includes('--reset');
const CARGA = { por: 'carga-inicial', nombre: 'Carga inicial' };
const TAMANO_LOTE = 300;
const TABLAS_DEMO = ['auditoria', 'lote_cambio', 'sesion_log', 'ejecucion_proceso', 'excepcion_rut'] as const;

function filaFiltro(f: FiltroSemilla) {
  return {
    id: f.id,
    etapa: f.etapa,
    grupo: f.grupo,
    nombre: f.nombre,
    codigos: f.codigos,
    tipo: f.tipo,
    definicion: JSON.stringify(f.definicion),
    orden: f.orden,
    activo: f.activo,
    valor: JSON.stringify(f.valor),
    version: 1,
    actualizado_por: CARGA.por,
    actualizado_nombre: CARGA.nombre,
    actualizado_en: Spanner.COMMIT_TIMESTAMP,
    eliminado: false,
  };
}

function filaParametro(p: ParametroSemilla) {
  return {
    id: p.id,
    nombre: p.nombre,
    codigos: p.codigos,
    tipo: p.tipo,
    definicion: JSON.stringify(p.definicion),
    orden: p.orden,
    valor: JSON.stringify(p.valor),
    version: 1,
    actualizado_por: CARGA.por,
    actualizado_nombre: CARGA.nombre,
    actualizado_en: Spanner.COMMIT_TIMESTAMP,
  };
}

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

  const resumen = await base.runTransactionAsync(async (tx) => {
    if (RESET) {
      await tx.runUpdate({ sql: 'DELETE FROM filtro WHERE TRUE' });
      await tx.runUpdate({ sql: 'DELETE FROM parametro_proceso WHERE TRUE' });
    }

    const [filtros] = await tx.run({ sql: 'SELECT id FROM filtro', json: true });
    const [parametros] = await tx.run({ sql: 'SELECT id FROM parametro_proceso', json: true });
    const [globales] = await tx.run({ sql: `SELECT id FROM config_estado WHERE id = 'global'`, json: true });
    const existentesFiltros = new Set((filtros as Array<{ id: string }>).map((f) => f.id));
    const existentesParametros = new Set((parametros as Array<{ id: string }>).map((p) => p.id));

    const nuevosFiltros = FILTROS.filter((f) => !existentesFiltros.has(f.id)).map(filaFiltro);
    const nuevosParametros = [...PARAMETROS, PROCESO].filter((p) => !existentesParametros.has(p.id)).map(filaParametro);
    const configInsertada = (globales as unknown[]).length === 0;

    if (nuevosFiltros.length > 0) tx.insert('filtro', nuevosFiltros);
    if (nuevosParametros.length > 0) tx.insert('parametro_proceso', nuevosParametros);
    if (configInsertada) {
      tx.insert('config_estado', { id: 'global', version: 1, actualizado_en: Spanner.COMMIT_TIMESTAMP });
    }

    await tx.commit();
    return {
      filtrosInsertados: nuevosFiltros.length,
      parametrosInsertados: nuevosParametros.length,
      configInsertada,
    };
  });

  log(RESET ? 'Modo --reset: tablas de definiciones borradas y recargadas.' : 'Modo incremental.');
  log(`Filtros insertados: ${resumen.filtrosInsertados}`);
  log(`Parámetros y proceso insertados: ${resumen.parametrosInsertados}`);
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

import { randomUUID } from 'node:crypto';
import { Spanner, type Database } from '@google-cloud/spanner';
import { USUARIOS_DEMO } from '@originacion/contracts';
import { FILTROS, PARAMETROS, PROCESO, type FiltroSemilla, type ParametroSemilla } from '../seed/definiciones.ts';
import { VARIABLES, type VariableSemilla } from '../seed/variables.ts';

const CARGA = { por: 'carga-inicial', nombre: 'Carga inicial' };

export interface ResultadoSembrado {
  filtrosInsertados: number;
  parametrosInsertados: number;
  variablesInsertadas: number;
  usuariosInsertados: number;
  configInsertada: boolean;
}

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

/** Ficha del catálogo (T7.1). El seed no escribe auditoría: es la carga inicial, no un cambio de un usuario. */
function filaVariable(v: VariableSemilla) {
  return {
    id: v.id,
    codigo: v.codigo,
    nombre: v.nombre,
    diccionario: v.diccionario,
    tipo: v.tipo,
    descripcion: v.descripcion,
    activa: v.activa,
    version: 1,
    creado_en: Spanner.COMMIT_TIMESTAMP,
    actualizado_en: Spanner.COMMIT_TIMESTAMP,
    actualizado_por: CARGA.por,
  };
}

/** Usuario del login simulado (T9.1): los 4 de demo, activos. El seed no escribe auditoría. */
function filaUsuario(u: (typeof USUARIOS_DEMO)[number]) {
  return {
    id: randomUUID(),
    correo: u.correo,
    nombre: u.nombre,
    rol: u.rol,
    activo: true,
    version: 1,
    creado_en: Spanner.COMMIT_TIMESTAMP,
    actualizado_en: Spanner.COMMIT_TIMESTAMP,
    actualizado_por: CARGA.por,
  };
}

/**
 * Inserta los usuarios de demo que faltan (se comparan por correo; los existentes no se tocan, aunque estén inactivos
 * o con otro rol). Devuelve cuántos insertó.
 */
export async function sembrarUsuarios(base: Database): Promise<number> {
  return base.runTransactionAsync(async (tx) => {
    const [existentes] = await tx.run({ sql: 'SELECT correo FROM usuario', json: true });
    const correos = new Set((existentes as Array<{ correo: string }>).map((u) => u.correo));
    const nuevos = USUARIOS_DEMO.filter((u) => !correos.has(u.correo)).map(filaUsuario);
    if (nuevos.length > 0) tx.insert('usuario', nuevos);
    await tx.commit();
    return nuevos.length;
  });
}

/**
 * Carga las definiciones iniciales (filtros, parámetros y proceso), el catálogo de variables, los usuarios de demo
 * (`sembrarUsuarios`; `--reset` no los borra) y la fila `config_estado` en `base`.
 * Idempotente: inserta solo lo que falta; lo existente no se toca (ni valores ni versiones). Una variable
 * ya existente (aunque esté eliminada) o cuyo código ya lo usa otra ficha vigente no se vuelve a insertar.
 * Con `reset` borra `filtro`, `parametro_proceso` y `variable` antes de cargar. No abre ni cierra la base.
 */
export async function sembrarDefiniciones(
  base: Database,
  opciones: { reset?: boolean } = {},
): Promise<ResultadoSembrado> {
  const resultado = await base.runTransactionAsync(async (tx) => {
    if (opciones.reset === true) {
      await tx.runUpdate({ sql: 'DELETE FROM filtro WHERE TRUE' });
      await tx.runUpdate({ sql: 'DELETE FROM parametro_proceso WHERE TRUE' });
      await tx.runUpdate({ sql: 'DELETE FROM variable WHERE TRUE' });
    }

    const [filtros] = await tx.run({ sql: 'SELECT id FROM filtro', json: true });
    const [parametros] = await tx.run({ sql: 'SELECT id FROM parametro_proceso', json: true });
    const [variables] = await tx.run({
      sql: 'SELECT id, codigo, eliminado_en IS NULL AS vigente FROM variable',
      json: true,
    });
    const [globales] = await tx.run({ sql: `SELECT id FROM config_estado WHERE id = 'global'`, json: true });
    const existentesFiltros = new Set((filtros as Array<{ id: string }>).map((f) => f.id));
    const existentesParametros = new Set((parametros as Array<{ id: string }>).map((p) => p.id));

    const nuevosFiltros = FILTROS.filter((f) => !existentesFiltros.has(f.id)).map(filaFiltro);
    const filasVariables = variables as Array<{ id: string; codigo: string; vigente: boolean }>;
    const idsVariables = new Set(filasVariables.map((v) => v.id));
    const codigosVariables = new Set(filasVariables.filter((v) => v.vigente).map((v) => v.codigo));
    const nuevasVariables = VARIABLES.filter((v) => !idsVariables.has(v.id) && !codigosVariables.has(v.codigo)).map(
      filaVariable,
    );
    const nuevosParametros = [...PARAMETROS, PROCESO].filter((p) => !existentesParametros.has(p.id)).map(filaParametro);
    const configInsertada = (globales as unknown[]).length === 0;

    if (nuevosFiltros.length > 0) tx.insert('filtro', nuevosFiltros);
    if (nuevosParametros.length > 0) tx.insert('parametro_proceso', nuevosParametros);
    if (nuevasVariables.length > 0) tx.insert('variable', nuevasVariables);
    if (configInsertada) {
      tx.insert('config_estado', { id: 'global', version: 1, actualizado_en: Spanner.COMMIT_TIMESTAMP });
    }

    await tx.commit();
    return {
      filtrosInsertados: nuevosFiltros.length,
      parametrosInsertados: nuevosParametros.length,
      variablesInsertadas: nuevasVariables.length,
      usuariosInsertados: 0,
      configInsertada,
    };
  });
  return { ...resultado, usuariosInsertados: await sembrarUsuarios(base) };
}

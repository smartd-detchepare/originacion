import { randomUUID } from 'node:crypto';
import { Spanner, type Database } from '@google-cloud/spanner';
import { USUARIOS_DEMO, USUARIOS_INICIALES, type UsuarioDemo } from '@originacion/contracts';
import { generarSqlDefiniciones } from './exportar-definiciones-sql.ts';
import { leerSentencias } from './verificar-sql.ts';

const CARGA = { por: 'carga-inicial', nombre: 'Carga inicial' };

export interface ResultadoSembrado {
  filtrosInsertados: number;
  parametrosInsertados: number;
  usuariosInsertados: number;
  configInsertada: boolean;
}

/** Usuario del login simulado (T9.1): los iniciales y los de demo, activos. El seed no escribe auditoría. */
function filaUsuario(u: UsuarioDemo) {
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
 * Inserta los usuarios iniciales y de demo que faltan (se comparan por correo; los existentes no se tocan, aunque estén inactivos
 * o con otro rol). Devuelve cuántos insertó.
 */
export async function sembrarUsuarios(base: Database): Promise<number> {
  return base.runTransactionAsync(async (tx) => {
    const [existentes] = await tx.run({ sql: 'SELECT correo FROM mantenedor_config.usuario', json: true });
    const correos = new Set((existentes as Array<{ correo: string }>).map((u) => u.correo));
    const nuevos = [...USUARIOS_INICIALES, ...USUARIOS_DEMO].filter((u) => !correos.has(u.correo)).map(filaUsuario);
    if (nuevos.length > 0) tx.insert('mantenedor_config.usuario', nuevos);
    await tx.commit();
    return nuevos.length;
  });
}

/**
 * Carga las definiciones iniciales (filtros, parámetros y proceso), los usuarios iniciales y de demo
 * (`sembrarUsuarios`; `--reset` no los borra) y la fila `config_estado` en `base`.
 * Ejecuta las sentencias de `generarSqlDefiniciones()` (INSERT OR IGNORE, el mismo SQL de `definiciones.sql`).
 * Idempotente: inserta solo lo que falta; lo existente no se toca (ni valores ni versiones).
 * Con `reset` borra `filtro` y `parametro_proceso` antes de cargar. No abre ni cierra la base.
 */
export async function sembrarDefiniciones(
  base: Database,
  opciones: { reset?: boolean } = {},
): Promise<ResultadoSembrado> {
  const sentencias = leerSentencias(generarSqlDefiniciones());
  const resultado = await base.runTransactionAsync(async (tx) => {
    if (opciones.reset === true) {
      await tx.runUpdate({ sql: 'DELETE FROM mantenedor_config.filtro WHERE TRUE' });
      await tx.runUpdate({ sql: 'DELETE FROM mantenedor_config.parametro_proceso WHERE TRUE' });
    }
    const insertados = { filtro: 0, parametro_proceso: 0, config_estado: 0 };
    for (const sql of sentencias) {
      const tabla = /^INSERT OR IGNORE INTO mantenedor_config\.(\w+)/.exec(sql)?.[1] as
        keyof typeof insertados | undefined;
      if (tabla === undefined || !(tabla in insertados)) throw new Error(`Sentencia inesperada: ${sql.slice(0, 60)}`);
      const [filas] = await tx.runUpdate({ sql });
      insertados[tabla] += filas;
    }
    await tx.commit();
    return {
      filtrosInsertados: insertados.filtro,
      parametrosInsertados: insertados.parametro_proceso,
      usuariosInsertados: 0,
      configInsertada: insertados.config_estado > 0,
    };
  });
  return { ...resultado, usuariosInsertados: await sembrarUsuarios(base) };
}

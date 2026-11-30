import { randomBytes } from 'node:crypto';
import type { Database, Spanner } from '@google-cloud/spanner';
import { crearCliente, leerConfiguracion } from '../../../db/scripts/cliente.ts';
import { migrar } from '../../../db/scripts/migrar.ts';
import { sembrarDefiniciones, sembrarUsuarios } from '../../../db/scripts/sembrar.ts';
import type { SpannerConfig } from '../../src/spanner/index.js';

export interface BaseTemporal {
  /** Configuración que apunta a la base temporal (para `SPANNER_CONFIG`). */
  config: SpannerConfig;
  database: Database;
  /** Borra la base temporal y cierra el cliente. Llamar en `afterAll`. */
  borrar(): Promise<void>;
}

/** Nombre único y válido para Spanner (2-30 caracteres, minúsculas, dígitos, `-` y `_`). */
function nombreUnico(): string {
  return `int-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
}

/**
 * Crea una base temporal en la instancia del emulador, le aplica las migraciones (y, con `sembrar`, las
 * definiciones iniciales de filtros, parámetros y proceso) y la devuelve.
 * Una por suite: nunca usa la base de desarrollo (`SPANNER_DATABASE`).
 */
export async function crearBaseTemporal(opciones: { sembrar?: boolean } = {}): Promise<BaseTemporal> {
  const base = leerConfiguracion();
  const spanner: Spanner = crearCliente(base);
  const instancia = spanner.instance(base.instancia);
  const nombre = nombreUnico();
  let database: Database | undefined;
  try {
    const [, operacion] = await instancia.createDatabase(nombre);
    await operacion.promise();
    database = instancia.database(nombre);
    await migrar(database);
    // El login local exige la tabla `usuario`: siempre lleva los 4 de demo.
    if (opciones.sembrar === true) await sembrarDefiniciones(database);
    else await sembrarUsuarios(database);
  } catch (error) {
    await database?.delete().catch(() => undefined);
    spanner.close();
    throw error;
  }
  const baseCreada = database;
  return {
    config: { proyecto: base.proyecto, instancia: base.instancia, base: nombre, emulador: base.emulador },
    database: baseCreada,
    async borrar() {
      try {
        await baseCreada.delete();
      } finally {
        spanner.close();
      }
    },
  };
}

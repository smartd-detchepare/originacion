import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Spanner } from '@google-cloud/spanner';

const raiz = resolve(import.meta.dirname, '..', '..');

/** Carga `.env` (o `.env.example` si no existe). Lo ya definido en el entorno tiene prioridad. */
function cargarEntorno(): void {
  for (const nombre of ['.env', '.env.example']) {
    const ruta = resolve(raiz, nombre);
    if (existsSync(ruta)) {
      process.loadEnvFile(ruta);
      return;
    }
  }
}

export interface Configuracion {
  proyecto: string;
  instancia: string;
  base: string;
  emulador: string;
}

export function leerConfiguracion(): Configuracion {
  cargarEntorno();
  const emulador = process.env['SPANNER_EMULATOR_HOST'] ?? 'localhost:9010';
  // El cliente de Spanner lee esta variable para apuntar al emulador.
  process.env['SPANNER_EMULATOR_HOST'] = emulador;
  return {
    proyecto: process.env['GCP_PROJECT'] ?? 'smartd-local',
    instancia: process.env['SPANNER_INSTANCE'] ?? 'local',
    base: process.env['SPANNER_DATABASE'] ?? 'originacion-config',
    emulador,
  };
}

export interface OpcionesPublicacion {
  /** Schema donde se publica (`PUBLICACION_SCHEMA`). */
  schema: string;
  /** `FEATURE_EXCEPCIONES`: con `false` no se publican excepciones. */
  excepciones: boolean;
}

const IDENTIFICADOR = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;

/** Lee `PUBLICACION_SCHEMA` (por defecto `mantenedor_propuesta`) y `FEATURE_EXCEPCIONES` (por defecto `false`). */
export function leerPublicacion(): OpcionesPublicacion {
  const schema = (process.env['PUBLICACION_SCHEMA'] ?? '').trim() || 'mantenedor_propuesta';
  if (!IDENTIFICADOR.test(schema)) {
    throw new Error(`PUBLICACION_SCHEMA inválido: debe cumplir ${IDENTIFICADOR.source}.`);
  }
  return { schema, excepciones: (process.env['FEATURE_EXCEPCIONES'] ?? '').trim().toLowerCase() === 'true' };
}

export function crearCliente(config: Configuracion): Spanner {
  return new Spanner({ projectId: config.proyecto });
}

export function log(mensaje: string): void {
  process.stdout.write(`${mensaje}\n`);
}

export const carpetaMigraciones = resolve(raiz, 'db', 'migrations');

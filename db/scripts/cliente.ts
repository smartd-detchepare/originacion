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

export function crearCliente(config: Configuracion): Spanner {
  return new Spanner({ projectId: config.proyecto });
}

export function log(mensaje: string): void {
  process.stdout.write(`${mensaje}\n`);
}

export const carpetaMigraciones = resolve(raiz, 'db', 'migrations');

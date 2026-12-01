import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BASE_E2E } from './entorno.ts';

const raiz = resolve(import.meta.dirname, '..', '..');

/** Consulta de solo lectura sobre la base de e2e. Devuelve las filas tal como las entrega `scripts/base.ts consultar`. */
export function consultarBase<T>(sql: string): T[] {
  const salida = execFileSync(
    resolve(raiz, 'node_modules', '.bin', 'tsx'),
    [resolve(raiz, 'e2e', 'scripts', 'base.ts'), 'consultar', sql],
    {
      env: { ...process.env, SPANNER_DATABASE: BASE_E2E },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  return JSON.parse(salida) as T[];
}

/** Deja la base de e2e como recién sembrada. Se llama en `beforeEach` para que ninguna prueba dependa del orden. */
export function reiniciarBase(): void {
  execFileSync(
    resolve(raiz, 'node_modules', '.bin', 'tsx'),
    [resolve(raiz, 'e2e', 'scripts', 'base.ts'), 'reiniciar'],
    {
      env: { ...process.env, SPANNER_DATABASE: BASE_E2E },
      stdio: 'pipe',
    },
  );
}

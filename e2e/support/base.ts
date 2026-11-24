import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BASE_E2E } from './entorno.ts';

const raiz = resolve(import.meta.dirname, '..', '..');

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

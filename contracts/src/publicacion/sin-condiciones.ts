import type { Propuesta } from './propuesta.js';

/**
 * Ids de las restricciones que se publican como regla sin ninguna condición: el proceso no las aplica porque no tienen
 * una columna equivalente en los tablones. La regla de renta (`RENTA_PROSPECTO`) tiene plantilla propia y no cuenta.
 */
export function restriccionesSinCondiciones(propuesta: Propuesta): string[] {
  const conCondiciones = new Set(propuesta.condiciones.map((c) => String(c['regla_id'])));
  return propuesta.reglas
    .filter((r) => r['tipo_regla'] === 'CONDICIONES' && !conCondiciones.has(String(r['regla_id'])))
    .map((r) => String(r['regla_id']));
}

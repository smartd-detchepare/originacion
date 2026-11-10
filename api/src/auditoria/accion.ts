import { isDeepStrictEqual } from 'node:util';
import type { DataItem, ItemConfig } from '@originacion/contracts';

/** Acciones de `auditoria.accion` que produce un guardado de lote (crear/eliminar son de otros flujos). */
export type AccionAuditoria = 'editar' | 'activar' | 'desactivar' | 'detener' | 'reactivar';

const sinOn = (d: Record<string, unknown>): [string, unknown][] => Object.entries(d).filter(([k]) => k !== 'on');

/**
 * Acción de auditoría de un cambio: `detener`/`reactivar` para `proceso` (según quede `activo`);
 * `activar`/`desactivar` si solo cambió `on`; `editar` en cualquier otro caso.
 */
export function deducirAccion(antes: ItemConfig, despues: DataItem): AccionAuditoria {
  if (antes.tipo === 'proceso') return 'activo' in despues && despues.activo ? 'reactivar' : 'detener';
  const a = antes.data as Record<string, unknown>;
  const d = despues as Record<string, unknown>;
  const cambioOn = 'on' in a && 'on' in d && a['on'] !== d['on'];
  if (cambioOn && isDeepStrictEqual(Object.fromEntries(sinOn(a)), Object.fromEntries(sinOn(d))))
    return d['on'] === true ? 'activar' : 'desactivar';
  return 'editar';
}

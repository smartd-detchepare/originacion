import { InjectionToken } from '@angular/core';

/**
 * Cambios sin guardar del borrador. T3.5 (store) lo reemplaza con el conteo real. Un número es la cantidad de ítems
 * (el aviso de cerrar sesión la menciona); `true` indica que hay cambios sin saber cuántos.
 */
export const CAMBIOS_PENDIENTES = new InjectionToken<() => number | boolean>('CAMBIOS_PENDIENTES', {
  providedIn: 'root',
  factory: () => () => false,
});

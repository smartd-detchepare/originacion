import type { DataItem } from '@originacion/contracts';

// Formas de `data` de los controles de parámetros, tomadas de los contratos.

export type DataFecha = Extract<DataItem, { value: string | null }>;
/** Ventana de bloqueo `{value: [horaInicio, horaFin]}`. */
export type DataLockwin = { value: [number, number] };

export const esDataFecha = (d: DataItem): d is DataFecha =>
  'value' in d && (d.value === null || typeof d.value === 'string');
export const esDataLockwin = (d: DataItem): d is DataLockwin => 'value' in d && Array.isArray(d.value);

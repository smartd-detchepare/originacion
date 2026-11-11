import type { DataItem } from '@originacion/contracts';

/** Novedad de tipo `rango`: cambia si el monto varía sobre un umbral (en pesos) cada N meses o más. */
export type DataRango = Extract<DataItem, { on: boolean; monto: number; meses: number }>;

export const esDataRango = (d: DataItem): d is DataRango =>
  'on' in d && 'monto' in d && typeof d.monto === 'number' && 'meses' in d;

/** Umbral del prototipo: el monto se edita en miles de pesos (M$). */
export const MILES = 1000;

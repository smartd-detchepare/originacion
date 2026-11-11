import type { DataItem, ItemConfig } from '@originacion/contracts';

// Tipos de `definicion` y `data` de cada control, tomados de los contratos (sin duplicar formas).

export type DefinicionWindow = Extract<ItemConfig, { tipo: 'window' }>['definicion'];
export type DefinicionSlider = Extract<ItemConfig, { tipo: 'slider' }>['definicion'];
export type DefinicionRange = Extract<ItemConfig, { tipo: 'range' }>['definicion'];

export type DataWindow = Extract<DataItem, { meses: number }>;
export type DataSlider = Extract<DataItem, { value: number }>;
export type DataFlag = Extract<DataItem, { value: boolean }>;
/** Restricción (`{on, value}`) o parámetro de horas (`{value}`): los dos llevan un par `[desde, hasta]`. */
export type DataRange = Extract<DataItem, { value: readonly [number, number] }>;

export const esDataWindow = (d: DataItem): d is DataWindow => 'meses' in d;
export const esDataSlider = (d: DataItem): d is DataSlider => 'value' in d && typeof d.value === 'number';
export const esDataFlag = (d: DataItem): d is DataFlag => 'value' in d && typeof d.value === 'boolean';
export const esDataRange = (d: DataItem): d is DataRange => 'value' in d && Array.isArray(d.value);

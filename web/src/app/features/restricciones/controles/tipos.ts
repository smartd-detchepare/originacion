import type { DataItem, DataSlider, DataWindow, ItemConfig } from '@originacion/contracts';

export type { DataSlider, DataWindow };

/** Data de un solo switch (`flag`): `{on, value, columnas?}`. */
export type DataFlag = Extract<DataItem, { value: boolean; on: boolean }>;

// Tipos de `definicion` y `data` de cada control, tomados de los contratos (sin duplicar formas).

export type DefinicionWindow = Extract<ItemConfig, { tipo: 'window' }>['definicion'];
export type DefinicionSlider = Extract<ItemConfig, { tipo: 'slider' }>['definicion'];
export type DefinicionRange = Extract<ItemConfig, { tipo: 'range' }>['definicion'];

/** Restricción (`{on, value}`) o parámetro de horas (`{value}`): los dos llevan un par `[desde, hasta]`. */
export type DataRange = Extract<DataItem, { value: readonly [number, number] }>;

export const esDataWindow = (d: DataItem): d is DataWindow => 'meses' in d;
export const esDataSlider = (d: DataItem): d is DataSlider => 'value' in d && typeof d.value === 'number';
export const esDataRange = (d: DataItem): d is DataRange => 'value' in d && Array.isArray(d.value);
export const esDataFlag = (d: DataItem): d is DataFlag => 'on' in d && 'value' in d && typeof d.value === 'boolean';

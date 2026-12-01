/**
 * Límites de las barras de Restricciones (deslizadores y «Monto tolerado» de las ventanas). Funciones puras, única
 * fuente para la web y la API. Los límites viajan en la `data` del ítem y solo los cambia un Admin; sin ellos rigen
 * los de la definición (deslizador) o los del monto por defecto.
 */

import type { DataSlider, DataWindow } from '../dominio/item.js';

/** Mínimo, máximo y paso del «Monto tolerado» cuando la data no trae límites propios. */
export const MONTO_MIN_DEFECTO = 0;
export const MONTO_MAX_DEFECTO = 2_000_000;
export const MONTO_PASO = 50_000;

const EPS = 1e-9;

/** Extremos y paso de una barra. */
export interface LimitesBarra {
  min: number;
  max: number;
  step: number;
}

/** Lo mínimo de un deslizador que se necesita para saber sus límites efectivos. */
export interface ItemSlider {
  definicion: { min: number; max: number; step: number };
  data: { min?: number | undefined; max?: number | undefined };
}

/** Lo mínimo de una ventana con monto que se necesita para saber los límites efectivos del monto. */
export interface ItemMonto {
  data: { montoMin?: number | undefined; montoMax?: number | undefined };
}

/** Límites efectivos de un deslizador: los de la data o, si faltan, los de la definición. */
export function limitesSlider(item: ItemSlider): LimitesBarra {
  const { min, max, step } = item.definicion;
  return { min: item.data.min ?? min, max: item.data.max ?? max, step };
}

/** Límites efectivos del «Monto tolerado»: los de la data o, si faltan, 0 y 2.000.000 (paso fijo de 50.000). */
export function limitesMonto(item: ItemMonto): LimitesBarra {
  return {
    min: item.data.montoMin ?? MONTO_MIN_DEFECTO,
    max: item.data.montoMax ?? MONTO_MAX_DEFECTO,
    step: MONTO_PASO,
  };
}

/** ¿Los dos límites son iguales? (`step` no se compara: no es editable.) */
export const mismosLimites = (a: LimitesBarra, b: LimitesBarra): boolean => a.min === b.min && a.max === b.max;

/** ¿`v` es un múltiplo entero de `step`? */
export function esMultiplo(v: number, step: number): boolean {
  const k = v / step;
  return Math.abs(k - Math.round(k)) < EPS * Math.max(1, Math.abs(k));
}

/** Error de un límite: `campo` dice cuál. */
export interface ErrorLimite {
  campo: 'min' | 'max';
  mensaje: string;
}

/** Valida los límites de una barra: `min ≥ 0`, múltiplos del paso y `min < max`. Mensajes en español, sin el valor. */
export function validarLimites({ min, max, step }: LimitesBarra): ErrorLimite[] {
  const errores: ErrorLimite[] = [];
  if (!Number.isFinite(min)) errores.push({ campo: 'min', mensaje: 'Ingresa un número' });
  else if (min < 0) errores.push({ campo: 'min', mensaje: 'El mínimo no puede ser negativo' });
  else if (!esMultiplo(min, step)) errores.push({ campo: 'min', mensaje: `El mínimo debe ser múltiplo de ${step}` });
  if (!Number.isFinite(max)) errores.push({ campo: 'max', mensaje: 'Ingresa un número' });
  else if (!esMultiplo(max, step)) errores.push({ campo: 'max', mensaje: `El máximo debe ser múltiplo de ${step}` });
  else if (Number.isFinite(min) && min >= max) {
    errores.push({ campo: 'max', mensaje: 'El máximo debe ser mayor que el mínimo' });
  }
  return errores;
}

/** Lleva `valor` al límite más cercano si queda fuera de la barra. */
export const acotar = (valor: number, { min, max }: LimitesBarra): number => Math.min(max, Math.max(min, valor));

/** Mínimo y máximo nuevos de una barra. */
export type ExtremosBarra = Pick<LimitesBarra, 'min' | 'max'>;

/** Un deslizador con los extremos de su definición (los que rigen si la data no trae otros). */
export interface ItemSliderConLimites {
  definicion: { min: number; max: number; step: number };
  data: DataSlider;
}

/** Una ventana con «Monto tolerado». */
export interface ItemMontoConLimites {
  data: DataWindow;
}

/**
 * Data nueva de un deslizador (`item.definicion`) o del «Monto tolerado» de una ventana (sin `definicion`) con los
 * límites dados: el valor (`value` o `monto`) se lleva al límite más cercano si queda fuera, y los límites iguales a
 * los por defecto no se guardan en la data (así el ítem no figura como cambiado). No valida: usar `validarLimites`.
 */
export function conLimites(item: ItemSliderConLimites, extremos: ExtremosBarra): DataSlider;
export function conLimites(item: ItemMontoConLimites, extremos: ExtremosBarra): DataWindow;
export function conLimites(
  item: ItemSliderConLimites | ItemMontoConLimites,
  { min, max }: ExtremosBarra,
): DataSlider | DataWindow {
  if ('definicion' in item) {
    const { data, definicion } = item;
    const value = acotar(data.value, { min, max, step: definicion.step });
    const resto: DataSlider = { ...data };
    delete resto.min;
    delete resto.max;
    return { ...resto, value, ...(min === definicion.min ? {} : { min }), ...(max === definicion.max ? {} : { max }) };
  }
  const { data } = item;
  const monto = acotar(data.monto ?? 0, { min, max, step: MONTO_PASO });
  const resto: DataWindow = { ...data };
  delete resto.montoMin;
  delete resto.montoMax;
  return {
    ...resto,
    monto,
    ...(min === MONTO_MIN_DEFECTO ? {} : { montoMin: min }),
    ...(max === MONTO_MAX_DEFECTO ? {} : { montoMax: max }),
  };
}

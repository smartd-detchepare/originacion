import type { TipoItem } from '../dominio/item.js';
import { fmtDate } from '../formato/fechas.js';
import { clp, fmtVal, type DefinicionFormato } from '../formato/numeros.js';
import { ZONA_NEGOCIO, type Instante } from '../formato/zona.js';
import { MONTO_MAX_DEFECTO, MONTO_MIN_DEFECTO } from './limites.js';
import { lockText, type VentanaBloqueo } from './bloqueo.js';
import { procesoActivo } from './ejecucion.js';

/** Campos de la definición de un ítem que usan los textos. */
export interface DefinicionTexto extends DefinicionFormato {
  buckets?: readonly number[];
  hasMonto?: boolean;
  label?: string;
  inv?: string;
  min?: number;
  max?: number;
  step?: number;
}

/** Excepción mínima para el resumen (acepta `siempre`/`nunca` o `SIEMPRE`/`NUNCA`). */
export interface ExcepcionTexto {
  tipo: string;
}

/** Unión de las formas de `data` que leen los textos. */
export interface DataTexto {
  on?: boolean;
  meses?: number;
  monto?: number;
  /** Columnas elegidas de una ventana o de un switch (subconjunto de `codigos`). */
  columnas?: readonly string[];
  /** Límites de la barra (deslizador) o del monto tolerado (ventana), si un Admin los cambió. */
  min?: number;
  max?: number;
  montoMin?: number;
  montoMax?: number;
  value?: number | boolean | string | null | readonly [number, number];
  activo?: boolean;
  hasta?: string | null;
  lista?: readonly ExcepcionTexto[];
}

/** Ítem tal como lo recibe el frontend (`ItemConfig` cumple esta forma). `excepciones` es el resumen de la lista de RUT. */
export interface ItemTexto {
  tipo: TipoItem | 'excepciones';
  nombre: string;
  definicion: DefinicionTexto;
  data: DataTexto;
  /** Columnas de la regla; con `data.columnas` permiten decir «3 de 7 columnas». */
  codigos?: readonly string[];
}

/** `1` → `1 mes`; `N` → `N meses`. */
export const mesesTxt = (m: number): string => (m === 1 ? '1 mes' : `${m} meses`);

/** Detención del proceso: `hasta el 05-03-2026` o `indefinidamente`. */
export const stopTxt = (p: { hasta?: string | null }): string =>
  p.hasta ? `hasta el ${fmtDate(p.hasta)}` : 'indefinidamente';

const esSiempre = (e: ExcepcionTexto): boolean => e.tipo.toLowerCase() === 'siempre';

/** Cantidad de columnas activas y total, solo cuando la data trae `columnas`. */
function cuentaColumnas(item: ItemTexto): { n: number; total: number } | null {
  const { columnas } = item.data;
  if (!columnas) return null;
  const total = item.codigos?.length ?? columnas.length;
  const n = item.codigos ? item.codigos.filter((c) => columnas.includes(c)).length : columnas.length;
  return { n, total };
}

const columnasTxt = (item: ItemTexto): string | null => {
  const c = cuentaColumnas(item);
  return c && `${c.n} de ${c.total} columnas`;
};

const columnasChip = (item: ItemTexto): string | null => {
  const c = cuentaColumnas(item);
  return c && ` · ${c.n}/${c.total} col.`;
};

/** ` (barra $0 – $10.000.000)` si la data trae límites distintos de los de la definición; si no, vacío. */
function barraTxt(
  def: DefinicionFormato,
  base: { min: number; max: number },
  d: { min?: number | undefined; max?: number | undefined },
): string {
  const min = d.min ?? base.min;
  const max = d.max ?? base.max;
  return min === base.min && max === base.max ? '' : ` (barra ${fmtVal(def, min)} – ${fmtVal(def, max)})`;
}

/** Texto del valor de un ítem (para diffs, auditoría y conflictos). */
export function valueText(item: ItemTexto, ahora: Instante, tz: string = ZONA_NEGOCIO): string {
  const { definicion: def, data: d } = item;
  if ('on' in d && !d.on) return 'Inactivo';
  switch (item.tipo) {
    case 'window':
      return `${columnasTxt(item) ?? (def.buckets?.length ? 'Últimos ' + mesesTxt(d.meses ?? 0) : 'Corte semanal')}${
        def.hasMonto
          ? (d.monto ? `, tolera hasta ${clp(d.monto)}` : ', cualquier monto > $0') +
            barraTxt(
              { fmt: 'clp' },
              { min: MONTO_MIN_DEFECTO, max: MONTO_MAX_DEFECTO },
              { min: d.montoMin, max: d.montoMax },
            )
          : ''
      }`;
    case 'slider':
      return `${def.label}: ${fmtVal(def, num(d.value))}${barraTxt(def, { min: def.min ?? 0, max: def.max ?? 0 }, d)}`;
    case 'lockwin':
      return lockText(par(d.value));
    case 'range': {
      const [desde, hasta] = par(d.value);
      return `${fmtVal(def, desde)} – ${fmtVal(def, hasta)}`;
    }
    case 'flag': {
      // Solo switch: no tiene valor; si está activa, rige su condición fija (y las columnas elegidas, si las hay).
      const cols = columnasTxt(item);
      return cols ? `Activo, ${cols}` : 'Activo';
    }
    case 'literal':
      return 'Activo';
    case 'rango':
      return `Δ > ${clp(d.monto ?? 0)} y ≥ ${mesesTxt(d.meses ?? 0)}`;
    case 'date':
      return d.value ? fmtDate(String(d.value)) : 'Sin fecha';
    case 'proceso':
      return procesoActivo({ activo: !!d.activo, hasta: d.hasta }, ahora, tz) ? 'Activo' : `Detenido ${stopTxt(d)}`;
    case 'excepciones': {
      const lista = d.lista ?? [];
      const n = lista.length;
      const s = lista.filter(esSiempre).length;
      return `${n} RUT: ${s} siempre a Experian, ${n - s} nunca`;
    }
  }
}

function num(v: DataTexto['value']): number {
  return typeof v === 'number' ? v : 0;
}

function par(v: DataTexto['value']): VentanaBloqueo {
  return Array.isArray(v) ? [Number(v[0]), Number(v[1])] : [0, 0];
}

/** Texto de la condición de exclusión (resumen de restricciones). */
export function chipText(item: ItemTexto): string {
  const { definicion: def, data: d, nombre } = item;
  switch (item.tipo) {
    case 'window':
      return `${nombre}${columnasChip(item) ?? (def.buckets?.length ? ' · ' + d.meses + 'M' : '')}${def.hasMonto ? ' > ' + clp(d.monto ?? 0) : ''}`;
    case 'flag':
      return `${nombre}${columnasChip(item) ?? ''}`;
    case 'slider':
      return `${nombre} ${def.inv} ${fmtVal(def, num(d.value))}`;
    case 'range': {
      const [desde, hasta] = par(d.value);
      return `${nombre} fuera de ${fmtVal(def, desde)}–${fmtVal(def, hasta)}`;
    }
    default:
      return nombre;
  }
}

/** Texto de la decisión de una excepción por RUT (`TIPO_TXT` del prototipo). */
export const TIPO_EXCEPCION_TXT = {
  SIEMPRE: 'Siempre a Experian',
  NUNCA: 'Nunca a Experian',
} as const;

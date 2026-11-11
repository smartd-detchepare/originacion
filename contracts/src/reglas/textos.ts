import type { TipoItem } from '../dominio/item.js';
import { fmtDate } from '../formato/fechas.js';
import { clp, fmtVal, type DefinicionFormato } from '../formato/numeros.js';
import { ZONA_NEGOCIO, type Instante } from '../formato/zona.js';
import { lockText, type VentanaBloqueo } from './bloqueo.js';
import { procesoActivo } from './ejecucion.js';

/** Campos de la definición de un ítem que usan los textos. */
export interface DefinicionTexto extends DefinicionFormato {
  buckets?: readonly number[];
  hasMonto?: boolean;
  label?: string;
  inv?: string;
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
}

/** `1` → `1 mes`; `N` → `N meses`. */
export const mesesTxt = (m: number): string => (m === 1 ? '1 mes' : `${m} meses`);

/** Detención del proceso: `hasta el 05-03-2026` o `indefinidamente`. */
export const stopTxt = (p: { hasta?: string | null }): string =>
  p.hasta ? `hasta el ${fmtDate(p.hasta)}` : 'indefinidamente';

const esSiempre = (e: ExcepcionTexto): boolean => e.tipo.toLowerCase() === 'siempre';

/** Texto del valor de un ítem (para diffs, auditoría y conflictos). */
export function valueText(item: ItemTexto, ahora: Instante, tz: string = ZONA_NEGOCIO): string {
  const { definicion: def, data: d } = item;
  if ('on' in d && !d.on) return 'Inactivo';
  switch (item.tipo) {
    case 'window':
      return `${def.buckets?.length ? 'Últimos ' + mesesTxt(d.meses ?? 0) : 'Corte semanal'}${
        def.hasMonto ? (d.monto ? `, tolera hasta ${clp(d.monto)}` : ', cualquier monto > $0') : ''
      }`;
    case 'slider':
      return `${def.label}: ${fmtVal(def, num(d.value))}`;
    case 'lockwin':
      return lockText(par(d.value));
    case 'range': {
      const [desde, hasta] = par(d.value);
      return `${fmtVal(def, desde)} – ${fmtVal(def, hasta)}`;
    }
    case 'flag':
      return `Excluye si: ${d.value ? 'Sí' : 'No'}`;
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
      return `${nombre}${def.buckets?.length ? ' · ' + d.meses + 'M' : ''}${def.hasMonto ? ' > ' + clp(d.monto ?? 0) : ''}`;
    case 'slider':
      return `${nombre} ${def.inv} ${fmtVal(def, num(d.value))}`;
    case 'range': {
      const [desde, hasta] = par(d.value);
      return `${nombre} fuera de ${fmtVal(def, desde)}–${fmtVal(def, hasta)}`;
    }
    case 'flag':
      return d.value ? nombre : `${nombre}: No`;
    default:
      return nombre;
  }
}

/** Texto de la decisión de una excepción por RUT (`TIPO_TXT` del prototipo). */
export const TIPO_EXCEPCION_TXT = {
  SIEMPRE: 'Siempre a Experian',
  NUNCA: 'Nunca a Experian',
} as const;

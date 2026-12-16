/**
 * Condición de exclusión de una restricción, armada desde `definicion.excluye`, sus columnas y el valor en edición.
 * Función pura, única fuente para la web (información técnica de la tarjeta) y las pruebas.
 */
import type { OperadorExclusion } from '../dominio/item.js';
import { clp, fmtVal, numeroCl, type DefinicionFormato } from '../formato/numeros.js';
import { columnasActivas } from './columnas.js';

/** Lo mínimo de una restricción que se necesita para armar el texto. */
export interface ItemExclusion {
  tipo: string;
  codigos: readonly string[];
  definicion: DefinicionFormato & {
    excluye?: { operador: OperadorExclusion; valor?: number | undefined } | undefined;
    buckets?: readonly number[] | undefined;
    hasMonto?: boolean | undefined;
  };
  data: {
    meses?: number | undefined;
    monto?: number | undefined;
    columnas?: readonly string[] | undefined;
    value?: unknown;
  };
}

/** Texto del comparador de exclusión. */
const SIGNO: Record<OperadorExclusion, string> = { '>': '>', '<': '<', '=': '=' };

/**
 * `Excluye si CAST_INT_1 > 0 o CAST_INT_2_6 > 0`. En las de barra usa el valor actual (`RTA_FINAL_MONTO < $2.100.000`) y en
 * las ventanas y los switch con columnas elegibles solo las columnas activas. `null` si la regla no declara cómo excluye (o no tiene columnas).
 */
export function textoExclusion(item: ItemExclusion): string | null {
  const { excluye } = item.definicion;
  if (!excluye) return null;
  const signo = SIGNO[excluye.operador];
  let columnas: readonly string[];
  let valor: string;
  switch (item.tipo) {
    case 'window': {
      if (item.definicion.hasMonto !== true) return null;
      columnas = columnasActivas({
        codigos: item.codigos,
        definicion: { buckets: item.definicion.buckets ?? [] },
        data: { meses: item.data.meses ?? 0, ...(item.data.columnas ? { columnas: item.data.columnas } : {}) },
      });
      valor = clp(item.data.monto ?? 0);
      break;
    }
    case 'slider': {
      columnas = item.codigos.slice(0, 1);
      valor = fmtVal(item.definicion, typeof item.data.value === 'number' ? item.data.value : 0);
      break;
    }
    case 'flag':
      columnas = columnasActivas({
        codigos: item.codigos,
        definicion: {},
        data: item.data.columnas ? { columnas: item.data.columnas } : {},
      });
      valor = numeroCl(excluye.valor ?? 0);
      break;
    default:
      return null;
  }
  if (columnas.length === 0) return null;
  return `Excluye si ${columnas.map((c) => `${c} ${signo} ${valor}`).join(' o ')}`;
}

/** Texto del popover «Condición adicional» para las reglas con plantilla `CMF_SEMANAL`; `null` en las demás. */
export function textoPlantilla(definicion: { plantilla?: string | undefined }): string | null {
  return definicion.plantilla === 'CMF_SEMANAL'
    ? 'Solo si CMF_FECHA_PROCESO > CMF_FECHA_PROCESO_1 + 1 mes (el corte semanal es más nuevo que el mensual)'
    : null;
}

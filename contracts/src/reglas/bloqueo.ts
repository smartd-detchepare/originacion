import { partesEnZona, ZONA_NEGOCIO, type Instante } from '../formato/zona.js';
import { pad } from '../formato/numeros.js';

/** Ventana de bloqueo `[horaInicio, horaFin]`; cruza medianoche si fin < inicio; sin bloqueo si son iguales. */
export type VentanaBloqueo = readonly [number, number];

/** Ventana por defecto del proceso diario (23:00 a 04:00). */
export const BLOQUEO_POR_DEFECTO: VentanaBloqueo = [23, 4];

export interface EstadoBloqueo {
  locked: boolean;
  a: number;
  b: number;
  /** Solo presente (true) cuando inicio = fin: no hay horario de bloqueo. */
  none?: true;
}

/** `7` → `07:00` */
export const hh = (h: number): string => `${pad(h)}:00`;

/** Descripción de la ventana, p. ej. `23:00 a 04:00 del día siguiente · 5 h`. */
export function lockText([a, b]: VentanaBloqueo): string {
  if (a === b) return 'Sin bloqueo (misma hora de inicio y fin)';
  const dur = (b - a + 24) % 24;
  return `${hh(a)} a ${hh(b)}${b < a ? ' del día siguiente' : ''} · ${dur} h`;
}

/** ¿Está bloqueada la edición en `ahora` (hora de la zona `tz`)? Inicio incluido, fin excluido. */
export function lockState(
  v: VentanaBloqueo | null | undefined,
  ahora: Instante,
  tz: string = ZONA_NEGOCIO,
): EstadoBloqueo {
  const [a, b] = v ?? BLOQUEO_POR_DEFECTO;
  if (a === b) return { locked: false, a, b, none: true };
  const p = partesEnZona(ahora, tz);
  const h = p.hora + p.minuto / 60;
  return { locked: a < b ? h >= a && h < b : h >= a || h < b, a, b };
}

/** Línea de estado bajo la ventana: `Ahora: bloqueado hasta las 04:00.` */
export function lockStateText(
  v: VentanaBloqueo | null | undefined,
  ahora: Instante,
  tz: string = ZONA_NEGOCIO,
): string {
  const st = lockState(v, ahora, tz);
  if (st.none) return 'Ahora: edición habilitada (sin horario de bloqueo).';
  return st.locked
    ? `Ahora: bloqueado hasta las ${hh(st.b)}.`
    : `Ahora: edición habilitada. Próximo bloqueo a las ${hh(st.a)}.`;
}

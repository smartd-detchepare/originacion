import { fmtDate, hoyISO, sumarDias } from '../formato/fechas.js';
import { pad } from '../formato/numeros.js';
import { partesEnZona, ZONA_NEGOCIO, type Instante } from '../formato/zona.js';

/** Días máximos que puede durar una detención del proceso, contados desde hoy. */
export const DIAS_MAX_DETENCION = 7;

/** Última fecha `AAAA-MM-DD` que admite una detención nueva: hoy + `DIAS_MAX_DETENCION`. */
export function fechaMaxDetencion(hoy: string): string {
  return sumarDias(hoy, DIAS_MAX_DETENCION);
}

/** Data del ítem `proceso`: activo, o detenido (indefinidamente o hasta una fecha). */
export interface ProcesoData {
  activo: boolean;
  hasta?: string | null;
}

/** El proceso corre si está activo o si la fecha de detención `hasta` ya pasó. */
export function procesoActivo(p: ProcesoData, ahora: Instante, tz: string = ZONA_NEGOCIO): boolean {
  return p.activo || (!!p.hasta && p.hasta < hoyISO(ahora, tz));
}

/** Próxima ejecución mensual (viernes entre los días 18 y 24), p. ej. `vie 19-06`; `—` si no hay en 70 días. */
export function nextMonthly(ahora: Instante, tz: string = ZONA_NEGOCIO): string {
  const h = partesEnZona(ahora, tz);
  for (let i = 0; i < 70; i++) {
    const x = new Date(Date.UTC(h.anio, h.mes - 1, h.dia + i));
    const dia = x.getUTCDate();
    if (x.getUTCDay() === 5 && dia >= 18 && dia <= 24) return `vie ${pad(dia)}-${pad(x.getUTCMonth() + 1)}`;
  }
  return '—';
}

export type EstadoEjecucion = 'stop' | 'idle' | 'ok';

export interface InfoEjecucion {
  label: string;
  state: EstadoEjecucion;
  detail: string;
  foot: string;
}

/**
 * Estado de la próxima ejecución del proceso batch.
 * `full` es la fecha del parámetro `p_full` (`YYYY-MM-DD` o null): hasta ese día (incluido) corre en modo FULL.
 */
export function execInfo(
  proceso: ProcesoData,
  full: string | null | undefined,
  ahora: Instante,
  tz: string = ZONA_NEGOCIO,
): InfoEjecucion {
  if (!procesoActivo(proceso, ahora, tz)) {
    return {
      label: 'Detenida',
      state: 'stop',
      detail: proceso.hasta ? `Hasta el ${fmtDate(proceso.hasta)} (risk-start)` : 'Indefinidamente (hasta reactivarlo)',
      foot: 'Sin nuevas ofertas ni actualización del tablón',
    };
  }
  const { diaSemana: dow, dia: dd } = partesEnZona(ahora, tz);
  if (dow === 0 || dow === 6) {
    return {
      label: 'Sin ejecución',
      state: 'idle',
      detail: 'Solo de lunes a viernes',
      foot: `Próxima mensual: ${nextMonthly(ahora, tz)}`,
    };
  }
  const mensual = dow === 5 && dd >= 18 && dd <= 24;
  let label = mensual ? 'Novedades todos' : 'Novedades clientes';
  if (full && full >= hoyISO(ahora, tz)) label += ' · FULL';
  return {
    label,
    state: 'ok',
    detail: mensual ? 'Mensual · todos los RUT (CMF)' : 'Diaria · solo clientes',
    foot: mensual ? 'Ejecución mensual hoy' : `Próxima mensual: ${nextMonthly(ahora, tz)}`,
  };
}

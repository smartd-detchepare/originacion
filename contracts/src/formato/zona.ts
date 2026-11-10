/** Zona horaria de negocio: todas las horas y fechas de la interfaz se calculan en ella. */
export const ZONA_NEGOCIO = 'America/Santiago';

/** Instante en el tiempo: `Date` o milisegundos epoch. */
export type Instante = Date | number;

/** Componentes de calendario de un instante, vistos en una zona horaria. */
export interface PartesFecha {
  anio: number;
  /** 1 a 12 */
  mes: number;
  dia: number;
  /** 0 a 23 */
  hora: number;
  minuto: number;
  /** 0 = domingo ... 6 = sábado */
  diaSemana: number;
}

const DIAS_SEMANA: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const formateadores = new Map<string, Intl.DateTimeFormat>();

function formateador(tz: string): Intl.DateTimeFormat {
  let f = formateadores.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formateadores.set(tz, f);
  }
  return f;
}

/** Milisegundos epoch de un instante. */
export function aMs(instante: Instante): number {
  return typeof instante === 'number' ? instante : instante.getTime();
}

/** Descompone un instante en año, mes, día, hora, minuto y día de la semana de la zona `tz`. */
export function partesEnZona(instante: Instante, tz: string = ZONA_NEGOCIO): PartesFecha {
  const valores: Record<string, string> = {};
  for (const p of formateador(tz).formatToParts(aMs(instante))) valores[p.type] = p.value;
  return {
    anio: Number(valores['year']),
    mes: Number(valores['month']),
    dia: Number(valores['day']),
    hora: Number(valores['hour']) % 24,
    minuto: Number(valores['minute']),
    diaSemana: DIAS_SEMANA[valores['weekday'] ?? ''] ?? 0,
  };
}

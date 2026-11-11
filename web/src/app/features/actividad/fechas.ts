import { ZONA_NEGOCIO, partesEnZona } from '@originacion/contracts';

const MS_DIA = 86_400_000;

/** Suma `n` días (puede ser negativo) a un día `AAAA-MM-DD`; aritmética en UTC, sin cambios de hora. */
export function sumarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + n * MS_DIA).toISOString().slice(0, 10);
}

/** `2026-03-05` → `05-03` (marcas de los ejes de los gráficos). */
export function diaMes(dia: string): string {
  return `${dia.slice(8, 10)}-${dia.slice(5, 7)}`;
}

/** Día de la semana de un día `AAAA-MM-DD` (0 = domingo). */
export function diaSemana(dia: string): number {
  return new Date(`${dia}T12:00:00Z`).getUTCDay();
}

const horaSantiago = new Intl.DateTimeFormat('es-CL', {
  timeZone: ZONA_NEGOCIO,
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Fecha `DD-MM-AAAA` de una marca de tiempo, en America/Santiago. */
export function fechaEvento(ms: number): string {
  const p = partesEnZona(ms);
  return `${String(p.dia).padStart(2, '0')}-${String(p.mes).padStart(2, '0')}-${p.anio}`;
}

/** Hora `HH:mm:ss` de una marca de tiempo, en America/Santiago. */
export function horaEvento(ms: number): string {
  return horaSantiago.format(ms);
}

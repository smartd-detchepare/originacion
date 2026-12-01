import { pad } from './numeros.js';
import { aMs, partesEnZona, ZONA_NEGOCIO, type Instante } from './zona.js';

/** Fecha de hoy `YYYY-MM-DD` en la zona de negocio. */
export function hoyISO(ahora: Instante, tz: string = ZONA_NEGOCIO): string {
  const p = partesEnZona(ahora, tz);
  return `${p.anio}-${pad(p.mes)}-${pad(p.dia)}`;
}

/** `2026-03-05` → `05-03-2026`; vacío → `—`. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

/** Marca de tiempo → `DD-MM HH:mm` en la zona `tz`. */
export function fmtTs(ts: Instante, tz: string = ZONA_NEGOCIO): string {
  const p = partesEnZona(ts, tz);
  return `${pad(p.dia)}-${pad(p.mes)} ${pad(p.hora)}:${pad(p.minuto)}`;
}

/** Tiempo relativo: `hace unos segundos`, `hace N min` o la marca `DD-MM HH:mm`. */
export function rel(ts: Instante, ahora: Instante, tz: string = ZONA_NEGOCIO): string {
  const s = Math.round((aMs(ahora) - aMs(ts)) / 1000);
  if (s < 60) return 'hace unos segundos';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return fmtTs(ts, tz);
}

/** 'AAAA-MM-DD' + n días. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

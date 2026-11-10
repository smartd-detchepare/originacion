import { pad, partesEnZona, ZONA_NEGOCIO } from '@originacion/contracts';

const MS_MINUTO = 60_000;

/**
 * Instante (ISO 8601 con el desfase de la zona, p. ej. `2026-11-11T04:00:00-03:00`) en que termina el bloqueo:
 * la próxima vez que el reloj de `tz` marque `horaFin`:00 después de `ahora`.
 */
export function finBloqueoIso(ahora: Date, horaFin: number, tz: string = ZONA_NEGOCIO): string {
  const partes = partesEnZona(ahora, tz);
  const minutos = (((horaFin * 60 - (partes.hora * 60 + partes.minuto)) % 1440) + 1440) % 1440 || 1440;
  let fin = Math.floor(ahora.getTime() / MS_MINUTO) * MS_MINUTO + minutos * MS_MINUTO;
  // Un cambio de horario entre `ahora` y el fin desplaza la hora local: se corrige hasta que marque `horaFin`:00.
  for (let i = 0; i < 3; i++) {
    const p = partesEnZona(fin, tz);
    const desfase = (p.hora - horaFin) * 60 + p.minuto;
    if (desfase === 0) break;
    fin -= (desfase > 720 ? desfase - 1440 : desfase < -720 ? desfase + 1440 : desfase) * MS_MINUTO;
  }
  const p = partesEnZona(fin, tz);
  const offsetMin = Math.round((Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto) - fin) / MS_MINUTO);
  const signo = offsetMin < 0 ? '-' : '+';
  const abs = Math.abs(offsetMin);
  return `${p.anio}-${pad(p.mes)}-${pad(p.dia)}T${pad(p.hora)}:${pad(p.minuto)}:00${signo}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

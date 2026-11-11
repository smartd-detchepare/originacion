/**
 * Constantes compartidas por el orquestador (`scripts/ejecutar.ts`), la configuración de Playwright y las pruebas.
 * Todo vive en puertos y en una base propios para no tocar el entorno de desarrollo (api :3000, web :4200, base de demo).
 */

export const ZONA = 'America/Santiago';

/** Base propia de e2e dentro de la instancia del emulador (la crea, siembra y borra `npm run e2e`). */
export const BASE_E2E = 'originacion-e2e';

/** "Día" y "noche" son dos APIs con `FAKE_NOW` distinto; cada una tiene su propia web (mismo build, otro proxy). */
export const PUERTOS = { apiDia: 3100, apiNoche: 3101, webDia: 4300, webNoche: 4301 } as const;

/**
 * Hora simulada (de HOY en Santiago) del escenario diurno (fuera del bloqueo 23:00–04:00) y del nocturno (dentro).
 * Son horas tempranas a propósito: `presencia.visto_en` es una columna de commit timestamp y Spanner rechaza fechas
 * futuras, así que `FAKE_NOW` debe quedar en el pasado respecto de la hora real (salvo si se corre de madrugada,
 * cuando solo falla el latido de presencia, que no afecta a las pruebas).
 */
export const HORA_DIA = '04:30';
export const HORA_NOCHE = '00:30';

/** Secreto del JWT de desarrollo solo para e2e (la API lo exige con AUTH_MODE=local). No es un secreto real. */
export const SECRETO_JWT_E2E = 'e2e-solo-local-0123456789';

const hoyEnSantiago = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );

const horaEnSantiago = (d: Date): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

/**
 * `FAKE_NOW` ISO con zona para hoy (en Santiago) a la hora `hhmm`. Prueba los dos desfases de Chile (-03:00 verano,
 * -04:00 invierno) y se queda con el que vuelve a dar esa hora local.
 */
export function fakeNow(hhmm: string): string {
  const fecha = hoyEnSantiago();
  for (const desfase of ['-03:00', '-04:00']) {
    const instante = new Date(`${fecha}T${hhmm}:00${desfase}`);
    if (horaEnSantiago(instante) === hhmm) return `${fecha}T${hhmm}:00${desfase}`;
  }
  throw new Error(`No se pudo calcular FAKE_NOW para ${fecha} ${hhmm}`);
}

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
 * Hora simulada del escenario diurno (fuera del bloqueo 23:00–04:00) y del nocturno (dentro). `fakeNow` las ubica en
 * el día más reciente (hoy o antes, en Santiago) cuya hora ya pasó: `presencia.visto_en` es una columna de commit
 * timestamp y Spanner rechaza fechas futuras, así que `FAKE_NOW` nunca puede quedar adelantado a la hora real.
 */
export const HORA_DIA = '04:30';
export const HORA_NOCHE = '00:30';

/** Secreto del JWT de desarrollo solo para e2e (la API lo exige con AUTH_MODE=local). No es un secreto real. */
export const SECRETO_JWT_E2E = 'e2e-solo-local-0123456789';

export const hoyEnSantiago = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );

const horaEnSantiago = (d: Date): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

/** Día anterior (AAAA-MM-DD) de una fecha. */
export const diaAnterior = (fecha: string): string => {
  const [a = 0, m = 1, d = 1] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d - 1)).toISOString().slice(0, 10);
};

/** Margen para que `FAKE_NOW` no quede adelantado a la hora real por el tiempo que tarda en arrancar la API. */
const MARGEN_MS = 60_000;

/**
 * `FAKE_NOW` ISO con zona para la hora local `hhmm` (Santiago) del día más reciente en que esa hora ya pasó: hoy, o
 * ayer si hoy aún no llega (por ejemplo, de madrugada). Prueba los dos desfases de Chile (-03:00 verano, -04:00
 * invierno) y solo acepta el que vuelve a dar esa hora local, así que cuida el cambio de huso (una hora que no
 * existe ese día se descarta y se pasa al día anterior). Nunca devuelve un instante posterior a la hora real.
 */
export function fakeNow(hhmm: string): string {
  let fecha = hoyEnSantiago();
  for (let atras = 0; atras < 3; atras++, fecha = diaAnterior(fecha)) {
    for (const desfase of ['-03:00', '-04:00']) {
      const instante = new Date(`${fecha}T${hhmm}:00${desfase}`);
      if (horaEnSantiago(instante) === hhmm && instante.getTime() <= Date.now() - MARGEN_MS) {
        return `${fecha}T${hhmm}:00${desfase}`;
      }
    }
  }
  throw new Error(`No se pudo calcular FAKE_NOW para ${hhmm}`);
}

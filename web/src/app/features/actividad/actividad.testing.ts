import {
  diasDelRango,
  type ActividadRespuesta,
  type Evento,
  type Kpi,
  type ResumenRespuesta,
} from '@originacion/contracts';
import { sumarDias } from './fechas';

// Apoyo para las pruebas (no se usa en la aplicación).

const kpi = (valor: number, anterior: number, variacionPct: number | null): Kpi => ({ valor, anterior, variacionPct });

/** Resumen de ejemplo para el período `[desde, hasta]`: un cambio el último día y una ejecución correcta el primero. */
export function resumenDemo(desde: string, hasta: string): ResumenRespuesta {
  const dias = diasDelRango(desde, hasta);
  const fechas = Array.from({ length: dias }, (_, i) => sumarDias(desde, i));
  return {
    desde,
    hasta,
    dias,
    anteriorDesde: sumarDias(desde, -dias),
    anteriorHasta: sumarDias(desde, -1),
    kpis: {
      cambios: kpi(8, 4, 100),
      ejecucionesCorrectas: kpi(4, 4, 0),
      ejecucionesConError: kpi(2, 1, 100),
      ejecucionesNoEjecutadas: kpi(1, 0, null),
      analistas: kpi(2, 2, 0),
      conflictos: kpi(1, 1, 0),
    },
    usuarios: ['Ana Rojas', 'Pedro Soto'],
    series: {
      cambiosPorDia: fechas.map((fecha, i) => ({ fecha, cantidad: i === fechas.length - 1 ? 5 : 0 })),
      ejecucionesPorDia: fechas.map((fecha, i) =>
        i === 0
          ? { fecha, resultado: 'ok' as const, detalle: 'Novedades clientes · configuración v140 · duró 40 min' }
          : { fecha, resultado: null, detalle: null },
      ),
      porUsuario: [
        { usuario: 'ana.rojas@demo.local', usuarioNombre: 'Ana Rojas', cantidad: 5 },
        { usuario: 'pedro.soto@demo.local', usuarioNombre: 'Pedro Soto', cantidad: 3 },
      ],
      porSeccion: [
        { seccion: 'restricciones', cantidad: 6 },
        { seccion: 'novedades', cantidad: 2 },
        { seccion: 'parametros', cantidad: 0 },
      ],
    },
  };
}

/** Evento de ejemplo: un cambio de Ana Rojas en restricciones. */
export function eventoDemo(id: string, parcial: Partial<Evento> = {}): Evento {
  return {
    id,
    tipo: 'cambio',
    en: '2026-07-15T14:30:45.000Z',
    usuario: 'ana.rojas@demo.local',
    usuarioNombre: 'Ana Rojas',
    seccion: 'restricciones',
    entidadId: 'cast_cmf',
    nombre: 'CAST CMF',
    accion: 'update',
    version: 12,
    loteId: null,
    comentario: null,
    sobrescribio: null,
    detalle: 'CAST CMF: Activada',
    ...parcial,
  };
}

export const EJECUCION_DEMO: Evento = eventoDemo('e-ej', {
  tipo: 'ejecucion',
  en: '2026-07-15T00:10:00.000Z',
  usuario: 'Sistema',
  usuarioNombre: 'Sistema',
  seccion: null,
  accion: 'error',
  nombre: 'Novedades clientes',
  detalle: 'Novedades clientes · configuración v140 · Experian no respondió tras 3 intentos',
});

export const SESION_DEMO: Evento = eventoDemo('e-se', {
  tipo: 'sesion',
  en: '2026-07-15T12:00:00.000Z',
  seccion: null,
  accion: null,
  nombre: null,
  detalle: 'Ingreso con cuenta corporativa (Entra ID)',
});

export function paginaDemo(
  items: readonly Evento[],
  total = items.length,
  pagina = 1,
  tamano = 15,
): ActividadRespuesta {
  return { items: [...items], total, pagina, tamano };
}

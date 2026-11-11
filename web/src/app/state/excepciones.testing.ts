import type { Excepcion, ExcepcionServidor, GuardarExcepcionesRespuesta } from '@originacion/contracts';

// Apoyo para las pruebas (no se usa en la aplicación). RUT ficticios con dígito verificador correcto.

export const LOTE_EX_ID = '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c11';

const base = {
  creadoPor: 'ana.rojas@demo.local',
  creadoNombre: 'Ana Rojas',
  actualizadoPor: 'ana.rojas@demo.local',
  version: 1,
} as const;

/** Siempre a Experian, vigente hasta el 15-08-2026. */
export const EX_A: Excepcion = {
  ...base,
  rut: '15432876-9',
  tipo: 'SIEMPRE',
  motivo: 'Piloto comercial aprobado por riesgo',
  vigenteHasta: '2026-08-15',
  estado: 'vigente',
  creadoEn: '2026-07-13T15:00:00.000Z',
  actualizadoEn: '2026-07-13T15:00:00.000Z',
};

/** Nunca a Experian, sin vencimiento. */
export const EX_B: Excepcion = {
  ...base,
  rut: '9876543-3',
  tipo: 'NUNCA',
  motivo: 'El cliente pidió no recibir ofertas',
  vigenteHasta: null,
  estado: 'vigente',
  creadoPor: 'luis.perez@demo.local',
  creadoNombre: 'Luis Pérez',
  actualizadoPor: 'luis.perez@demo.local',
  creadoEn: '2026-07-06T15:00:00.000Z',
  actualizadoEn: '2026-07-06T15:00:00.000Z',
};

/** Nunca a Experian, venció el 10-07-2026 (hoy en las pruebas es el 15-07-2026). */
export const EX_C: Excepcion = {
  ...base,
  rut: '21345678-4',
  tipo: 'NUNCA',
  motivo: 'RUT usado en pruebas internas',
  vigenteHasta: '2026-07-10',
  estado: 'vencida',
  creadoPor: 'carla.munoz@demo.local',
  creadoNombre: 'Carla Muñoz',
  actualizadoPor: 'carla.munoz@demo.local',
  creadoEn: '2026-06-05T15:00:00.000Z',
  actualizadoEn: '2026-06-05T15:00:00.000Z',
};

export const LISTA_DEMO: readonly Excepcion[] = [EX_A, EX_B, EX_C];

/** Otro RUT válido, para agregar. */
export const RUT_NUEVO = '12345678-5';
export const RUT_NUEVO_2 = '1000005-K';

/** Copia de una excepción como la deja otro analista (otra versión y otros datos). */
export function modificada(e: Excepcion, version: number, parcial: Partial<Excepcion> = {}): Excepcion {
  return {
    ...e,
    version,
    actualizadoPor: 'luis.perez@demo.local',
    actualizadoEn: '2026-07-15T13:59:00.000Z',
    ...parcial,
  };
}

export const respuestaGuardado = (
  items: readonly Excepcion[],
  quitados: readonly string[] = [],
): GuardarExcepcionesRespuesta => ({ items: [...items], quitados: [...quitados], loteId: LOTE_EX_ID });

/** Lo que el servidor devuelve de un RUT en un 409: la fila sin el RUT. */
export function sinRut(e: Excepcion): ExcepcionServidor {
  return {
    tipo: e.tipo,
    motivo: e.motivo,
    vigenteHasta: e.vigenteHasta,
    estado: e.estado,
    version: e.version,
    creadoPor: e.creadoPor,
    creadoNombre: e.creadoNombre,
    creadoEn: e.creadoEn,
    actualizadoPor: e.actualizadoPor,
    actualizadoEn: e.actualizadoEn,
  };
}

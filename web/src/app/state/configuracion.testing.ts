import type { ConfiguracionRespuesta, ItemConfig } from '@originacion/contracts';

// Apoyo para las pruebas (no se usa en la aplicación). Datos tomados del seed (`db/seed/definiciones.ts`).

const AUTOR = { por: 'ana.rojas@demo.local', porNombre: 'Ana Rojas', en: '2026-07-10T14:00:00.000Z', version: 3 };

export const R_RENTA: ItemConfig = {
  id: 'r_renta_min',
  seccion: 'restricciones',
  grupo: 'renta',
  nombre: 'Renta mínima prospecto',
  codigos: ['RTA_FINAL_MONTO'],
  orden: 0,
  tipo: 'slider',
  definicion: {
    aplica: 'Prospectos',
    motivo: 'Renta menor a mercado objetivo',
    label: 'Renta mínima',
    fmt: 'clp',
    min: 0,
    max: 5000000,
    step: 50000,
    inv: '<',
    excluye: { operador: '<' },
    desc: 'Excluye a los prospectos (personas sin cuenta en BICE) cuya renta es menor que el mínimo definido. Si no hay dato de renta, no se excluye.',
  },
  data: { on: true, value: 2200000 },
  ...AUTOR,
};

export const R_MORA: ItemConfig = {
  id: 'r_mora_dir_cmf',
  seccion: 'restricciones',
  grupo: 'cmf',
  nombre: 'Moroso directo CMF',
  codigos: ['CMF_MORA_TOTAL_1'],
  orden: 4,
  tipo: 'window',
  definicion: { buckets: [1], hasMonto: true, pending: true, excluye: { operador: '>' } },
  data: { on: false, meses: 1, monto: 0 },
  ...AUTOR,
};

export const N_CUOTAS: ItemConfig = {
  id: 'n_BCO_DEU_CON_CUO',
  seccion: 'novedades',
  grupo: 'BANCO',
  nombre: 'BCO_DEU_CON_CUO',
  codigos: ['BCO_DEU_CON_CUO'],
  orden: 0,
  tipo: 'rango',
  definicion: { detalle: 'Recálculo Oferta' },
  data: { on: true, monto: 500000, meses: 1 },
  ...AUTOR,
};

export const N_TARJETA: ItemConfig = {
  id: 'n_BCO_DEU_CON_TAR_P',
  seccion: 'novedades',
  grupo: 'BANCO',
  nombre: 'BCO_DEU_CON_TAR_P',
  codigos: ['BCO_DEU_CON_TAR_P'],
  orden: 1,
  tipo: 'literal',
  definicion: {},
  data: { on: false },
  ...AUTOR,
};

export const P_FULL: ItemConfig = {
  id: 'p_full',
  seccion: 'parametros',
  grupo: null,
  nombre: 'Proceso full hasta',
  codigos: ['full-client'],
  orden: 0,
  tipo: 'date',
  definicion: {},
  data: { value: '2026-07-20' },
  ...AUTOR,
};

export const P_VENTANA: ItemConfig = {
  id: 'p_ventana',
  seccion: 'parametros',
  grupo: null,
  nombre: 'Horario bloqueado para iniciar',
  codigos: ['interval-min-start', 'interval-max-start'],
  orden: 1,
  tipo: 'range',
  definicion: { fmt: 'hour', min: 0, max: 23, step: 1 },
  data: { value: [2, 17] },
  ...AUTOR,
};

export const PROCESO: ItemConfig = {
  id: 'proceso',
  seccion: 'proceso',
  grupo: null,
  nombre: 'Estado del proceso',
  codigos: ['risk-start'],
  orden: 0,
  tipo: 'proceso',
  definicion: {},
  data: { activo: true, hasta: null },
  ...AUTOR,
  en: '2026-07-11T09:30:00.000Z',
};

export const ITEMS_DEMO: readonly ItemConfig[] = [R_RENTA, R_MORA, N_CUOTAS, N_TARJETA, P_FULL, P_VENTANA, PROCESO];

/** Miércoles 15 de julio de 2026, 10:00 en Santiago (UTC-4). */
export const AHORA_DEMO = '2026-07-15T14:00:00.000Z';

export function respuestaDemo(parcial: Partial<ConfiguracionRespuesta> = {}): ConfiguracionRespuesta {
  return { items: [...ITEMS_DEMO], configVersion: 10, ahora: AHORA_DEMO, ...parcial };
}

/** Copia del ítem con otra versión y otros datos (lo que guarda otro analista). */
export function conVersion<T extends ItemConfig>(
  item: T,
  version: number,
  data: T['data'],
  porNombre = 'Luis Pérez',
): T {
  return { ...item, version, data, porNombre, por: 'luis.perez@demo.local', en: '2026-07-15T13:59:00.000Z' };
}

/** Miércoles 15-07-2026 10:00 en Santiago (fuera del horario de bloqueo) y 23:30 (dentro, con la ventana 23:00 a 04:00). */
export const MIE_10_00 = Date.parse('2026-07-15T14:00:00.000Z');
export const MIE_23_30 = Date.parse('2026-07-16T03:30:00.000Z');

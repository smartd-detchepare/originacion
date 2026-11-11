import type { ConfiguracionRespuesta, ItemConfig } from '@originacion/contracts';
import { N_CUOTAS, N_TARJETA, PROCESO, P_FULL, R_MORA, respuestaDemo } from '../../state/configuracion.testing';

// Apoyo para las pruebas (no se usa en la aplicación): una muestra de reglas de los 4 tipos y varios grupos.

const AUTOR = { por: 'ana.rojas@demo.local', porNombre: 'Ana Rojas', en: '2026-07-10T14:00:00.000Z', version: 3 };

/** Renta mínima con la dirección del relleno y el símbolo de exclusión del seed. */
const R_RENTA_MINIMA: ItemConfig = {
  id: 'r_renta_min',
  seccion: 'restricciones',
  grupo: 'renta',
  nombre: 'Renta mínima prospecto',
  codigos: ['montoExclusionProspecto', 'RENTA_FINAL'],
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
    dir: 'right',
    inv: '<',
  },
  data: { on: true, value: 2200000 },
  ...AUTOR,
};

export const R_VIGENCIA: ItemConfig = {
  id: 'r_renta_vig',
  seccion: 'restricciones',
  grupo: 'renta',
  nombre: 'Vigencia de renta ingresada',
  codigos: ['PAU_FEC_ING'],
  orden: 1,
  tipo: 'slider',
  definicion: {
    aplica: 'Prospectos',
    motivo: 'Renta menor a mercado objetivo',
    label: 'Días de vigencia',
    fmt: 'num',
    unit: 'días',
    min: 0,
    max: 180,
    step: 1,
    dir: 'left',
    noChip: true,
    desc: 'Si no hay renta ingresada o tiene más días que este valor, se usa RENTA_FINAL; si no, la renta líquida en UF.',
  },
  data: { on: true, value: 62 },
  ...AUTOR,
};

export const R_CASTIGO: ItemConfig = {
  id: 'r_cast_dir_cmf',
  seccion: 'restricciones',
  grupo: 'cmf',
  nombre: 'Castigo directo CMF',
  codigos: ['CMF_SDO_CAS_DIR_1', 'CAST_CMF_2_6'],
  orden: 2,
  tipo: 'window',
  definicion: { aplica: 'Ambos', motivo: 'Mal comportamiento de pago', buckets: [1, 6, 12], hasMonto: true },
  data: { on: true, meses: 6, monto: 0 },
  ...AUTOR,
};

export const R_SEMANAL: ItemConfig = {
  id: 'r_cast_sem',
  seccion: 'restricciones',
  grupo: 'semanal',
  nombre: 'Castigo semanal',
  codigos: ['CAST_SEM'],
  orden: 3,
  tipo: 'window',
  definicion: { aplica: 'Ambos', motivo: 'Mal comportamiento de pago', buckets: [], hasMonto: false },
  data: { on: false, meses: 0 },
  ...AUTOR,
};

export const R_PEP: ItemConfig = {
  id: 'r_pep',
  seccion: 'restricciones',
  grupo: 'politicas',
  nombre: 'Persona expuesta políticamente (PEP)',
  codigos: ['BLO_PEP'],
  orden: 5,
  tipo: 'flag',
  definicion: { aplica: 'Ambos', motivo: 'Política', pending: true },
  data: { on: false, value: true },
  ...AUTOR,
};

export const R_EDAD: ItemConfig = {
  id: 'r_edad',
  seccion: 'restricciones',
  grupo: 'perfil',
  nombre: 'Edad',
  codigos: ['FECHA_NAC'],
  orden: 6,
  tipo: 'range',
  definicion: {
    aplica: 'Ambos',
    motivo: 'Fuera de rango de edad',
    pending: true,
    fmt: 'num',
    unit: 'años',
    min: 18,
    max: 100,
    step: 1,
  },
  data: { on: true, value: [21, 75] },
  ...AUTOR,
};

/** Siete reglas: renta 2 (1 con `noChip`), cmf 2, semanal 1, politicas 1, perfil 1; 4 activas y 3 por confirmar. */
export const RESTRICCIONES_DEMO: readonly ItemConfig[] = [
  R_RENTA_MINIMA,
  R_VIGENCIA,
  R_CASTIGO,
  R_MORA,
  R_SEMANAL,
  R_PEP,
  R_EDAD,
];

/** Respuesta de `GET /configuracion` con las reglas de muestra más novedades, parámetro y proceso. */
export function respuestaConRestricciones(): ConfiguracionRespuesta {
  return respuestaDemo({ items: [...RESTRICCIONES_DEMO, N_CUOTAS, N_TARJETA, P_FULL, PROCESO] });
}

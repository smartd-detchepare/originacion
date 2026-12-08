import type { ConfiguracionRespuesta, ItemConfig } from '@originacion/contracts';
import {
  N_CUOTAS,
  N_TARJETA,
  PROCESO,
  P_FULL,
  R_MORA,
  R_RENTA,
  respuestaDemo,
} from '../../state/configuracion.testing';

// Apoyo para las pruebas (no se usa en la aplicación): una muestra de reglas de los 4 tipos y varios grupos.

const AUTOR = { por: 'ana.rojas@demo.local', porNombre: 'Ana Rojas', en: '2026-07-10T14:00:00.000Z', version: 3 };

export const R_CASTIGO: ItemConfig = {
  id: 'r_cast_dir_cmf',
  seccion: 'restricciones',
  grupo: 'cmf',
  nombre: 'Castigo directo CMF',
  codigos: ['CMF_SDO_CAS_DIR_1', 'CAST_CMF_2_6'],
  orden: 2,
  tipo: 'window',
  definicion: {
    aplica: 'Ambos',
    motivo: 'Mal comportamiento de pago',
    buckets: [1, 6, 12],
    hasMonto: true,
    excluye: { operador: '>' },
  },
  data: { on: true, meses: 6, monto: 0 },
  ...AUTOR,
};

/** Solo switch del grupo semanal. */
export const R_SEMANAL: ItemConfig = {
  id: 'r_cast_sem',
  seccion: 'restricciones',
  grupo: 'semanal',
  nombre: 'Castigo CMF semanal',
  codigos: ['CMF_SDO_CAS_DIR'],
  orden: 3,
  tipo: 'flag',
  definicion: {
    aplica: 'Ambos',
    motivo: 'Mal comportamiento de pago',
    excluye: { operador: '>', valor: 0 },
    plantilla: 'CMF_SEMANAL',
    desc: 'Excluye a quien aparece con deuda castigada a su nombre en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual.',
  },
  data: { on: false, value: true },
  ...AUTOR,
};

/** Solo switch con varias columnas, del grupo interno; por confirmar. */
export const R_NORM: ItemConfig = {
  id: 'r_norm',
  seccion: 'restricciones',
  grupo: 'interno',
  nombre: 'Normalización',
  codigos: ['NORM_INT_1_3', 'NORM_INT_4_6'],
  orden: 5,
  tipo: 'flag',
  definicion: {
    aplica: 'Ambos',
    motivo: 'Mal comportamiento de pago',
    pending: true,
    excluye: { operador: '=', valor: 1 },
  },
  data: { on: false, value: true },
  ...AUTOR,
};

/** Cinco reglas: renta 1, cmf 2, semanal 1, interno 1; 2 activas y 2 por confirmar. */
export const RESTRICCIONES_DEMO: readonly ItemConfig[] = [R_RENTA, R_CASTIGO, R_MORA, R_SEMANAL, R_NORM];

/** Respuesta de `GET /configuracion` con las reglas de muestra más novedades, parámetro y proceso. */
export function respuestaConRestricciones(): ConfiguracionRespuesta {
  return respuestaDemo({ items: [...RESTRICCIONES_DEMO, N_CUOTAS, N_TARJETA, P_FULL, PROCESO] });
}

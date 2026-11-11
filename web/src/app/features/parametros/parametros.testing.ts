import type { ConfiguracionRespuesta, ItemConfig } from '@originacion/contracts';
import { P_FULL, P_VENTANA, PROCESO, respuestaDemo } from '../../state/configuracion.testing';

// Apoyo para las pruebas (no se usa en la aplicación): los tres parámetros y el proceso del seed.

export { P_FULL, P_VENTANA, PROCESO };

export const P_BLOQUEO: ItemConfig = {
  id: 'p_bloqueo',
  seccion: 'parametros',
  grupo: null,
  nombre: 'Bloqueo de edición del mantenedor',
  codigos: ['edit-lock-start', 'edit-lock-end'],
  orden: 2,
  tipo: 'lockwin',
  definicion: {
    desc: 'Durante este horario nadie puede modificar filtros ni parámetros, porque el proceso diario está usando la configuración vigente. Si la hora final es menor o igual a la inicial, el bloqueo termina al día siguiente.',
  },
  data: { value: [23, 4] },
  por: 'ana.rojas@demo.local',
  porNombre: 'Ana Rojas',
  en: '2026-07-10T14:00:00.000Z',
  version: 3,
};

/** Instantes de prueba en Santiago (julio = UTC-4). */
export const MIE_10_00 = Date.parse('2026-07-15T14:00:00.000Z');
export const MIE_23_30 = Date.parse('2026-07-16T03:30:00.000Z');
export const JUE_02_00 = Date.parse('2026-07-16T06:00:00.000Z');

export function respuestaParametros(proceso: ItemConfig = PROCESO): ConfiguracionRespuesta {
  return respuestaDemo({ items: [P_FULL, P_VENTANA, P_BLOQUEO, proceso] });
}

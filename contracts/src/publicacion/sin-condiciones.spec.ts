import { describe, expect, it } from 'vitest';
import type { Propuesta } from './propuesta.js';
import { restriccionesSinCondiciones } from './sin-condiciones.js';

const vacia: Propuesta = {
  reglas: [],
  condiciones: [],
  novedades: [],
  excepciones: [],
  parametros: [],
  control: [],
  observaciones: [],
};

describe('restriccionesSinCondiciones', () => {
  it('lista las reglas de condiciones sin ninguna fila, sin contar la de renta', () => {
    const p: Propuesta = {
      ...vacia,
      reglas: [
        { regla_id: 'r_cast', tipo_regla: 'CONDICIONES' },
        { regla_id: 'r_reserva', tipo_regla: 'CONDICIONES' },
        { regla_id: 'r_renta_min', tipo_regla: 'RENTA_PROSPECTO' },
        { regla_id: 'r_tc_onb', tipo_regla: 'CONDICIONES' },
      ],
      condiciones: [{ regla_id: 'r_cast', condicion_id: 1 }],
    };
    expect(restriccionesSinCondiciones(p)).toEqual(['r_reserva', 'r_tc_onb']);
  });

  it('sin reglas o con todas traducidas devuelve una lista vacía', () => {
    expect(restriccionesSinCondiciones(vacia)).toEqual([]);
    expect(
      restriccionesSinCondiciones({
        ...vacia,
        reglas: [{ regla_id: 'r_a', tipo_regla: 'CONDICIONES' }],
        condiciones: [{ regla_id: 'r_a' }],
      }),
    ).toEqual([]);
  });
});

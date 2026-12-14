import { ItemConfigSchema, type DataItem, type ItemConfig } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import { FILTROS, PARAMETROS, PROCESO } from '../../../db/seed/definiciones.ts';
import { validarContraDefinicion } from './validacion-definicion.js';

const HOY = '2026-11-10';

function item(
  tipo: string,
  seccion: string,
  definicion: Record<string, unknown>,
  data: Record<string, unknown>,
  codigos: string[] = [],
) {
  return ItemConfigSchema.parse({
    id: 'x',
    seccion,
    grupo: seccion === 'restricciones' ? 'g' : null,
    nombre: 'X',
    codigos,
    tipo,
    definicion,
    data,
    orden: 0,
    version: 1,
    por: 'a@demo.local',
    porNombre: 'A',
    en: '2026-11-10T12:00:00.000Z',
  });
}
const rutas = (i: ItemConfig, data: Record<string, unknown>) =>
  validarContraDefinicion(i, data as DataItem, HOY).map((e) => e.ruta);

describe('validarContraDefinicion', () => {
  it('los valores por defecto del seed cumplen su propia definición', () => {
    for (const f of FILTROS) {
      const i = item(
        f.tipo,
        f.etapa === 'RESTRICCION' ? 'restricciones' : 'novedades',
        f.definicion,
        { on: f.activo, ...f.valor },
        f.codigos,
      );
      expect(validarContraDefinicion(i, i.data as DataItem, HOY), f.id).toEqual([]);
    }
    for (const p of [...PARAMETROS, PROCESO]) {
      const i = item(p.tipo, p.id === 'proceso' ? 'proceso' : 'parametros', p.definicion, p.valor);
      expect(validarContraDefinicion(i, i.data as DataItem, HOY), p.id).toEqual([]);
    }
  });

  describe('slider', () => {
    const s = item(
      'slider',
      'restricciones',
      { fmt: 'clp', min: 0, max: 5000000, step: 50000 },
      { on: true, value: 0 },
    );
    it('acepta valores en rango y en paso', () => {
      expect(rutas(s, { on: true, value: 2200000 })).toEqual([]);
      expect(rutas(s, { on: false, value: 5000000 })).toEqual([]);
    });
    it('rechaza fuera de rango o fuera de paso', () => {
      expect(rutas(s, { on: true, value: 5050000 })).toEqual(['data.value']);
      expect(rutas(s, { on: true, value: -50000 })).toEqual(['data.value']);
      expect(rutas(s, { on: true, value: 2210000 })).toEqual(['data.value']);
    });
    describe('límites editables', () => {
      const v = (data: Record<string, unknown>) => rutas(s, { on: true, value: 2200000, ...data });
      it('acepta límites válidos y el valor dentro de ellos', () => {
        expect(v({ max: 10000000 })).toEqual([]);
        expect(v({ min: 100000, max: 3000000 })).toEqual([]);
        expect(rutas(s, { on: true, value: 8000000, max: 10000000 })).toEqual([]);
      });
      it('min >= max, negativo y no múltiplo del paso', () => {
        expect(v({ min: 3000000, max: 3000000 })).toEqual(['data.max']);
        expect(v({ min: 4000000, max: 3000000 })).toEqual(['data.max']);
        expect(v({ min: -50000 })).toEqual(['data.min']);
        expect(v({ max: 10000000 + 1000 })).toEqual(['data.max']);
        expect(v({ min: 10000 })).toEqual(['data.min']);
      });
      it('el valor debe quedar dentro de los límites efectivos', () => {
        expect(v({ max: 2000000 })).toEqual(['data.value']);
        expect(v({ min: 2500000 })).toEqual(['data.value']);
        expect(rutas(s, { on: true, value: 6000000 })).toEqual(['data.value']);
      });
      it('con límites inválidos no repite el error en el valor', () => {
        expect(v({ min: 3000000, max: 1000000 })).toEqual(['data.max']);
      });
    });
    describe('límites de la definición sin límites en la data', () => {
      // El máximo de la definición no es múltiplo del paso: sin min/max en la data no se revisa.
      const sd = item(
        'slider',
        'restricciones',
        { fmt: 'clp', min: 0, max: 5000025, step: 50000 },
        { on: true, value: 0 },
      );
      it('sin min/max en la data no da errores de límites', () => {
        expect(rutas(sd, { on: true, value: 0 })).toEqual([]);
      });
      it('con min/max inválidos en la data sigue dando error', () => {
        expect(rutas(sd, { on: true, value: 0, max: 5000025 })).toEqual(['data.max']);
        expect(rutas(sd, { on: true, value: 0, min: -50000 })).toEqual(['data.min', 'data.max']);
      });
    });
    it('rechaza una forma que no es de slider', () => {
      expect(rutas(s, { on: true, meses: 3 })).toEqual(['data']);
      expect(rutas(s, { on: true })).toEqual(['data']);
    });
  });

  describe('window', () => {
    const w = item(
      'window',
      'restricciones',
      { buckets: [3, 6, 12], hasMonto: true },
      { on: true, meses: 3, monto: 0 },
    );
    it('meses debe ser uno de los buckets', () => {
      expect(rutas(w, { on: true, meses: 6, monto: 100000 })).toEqual([]);
      expect(rutas(w, { on: true, meses: 5, monto: 100000 })).toEqual(['data.meses']);
      expect(rutas(w, { on: true, meses: 0, monto: 100000 })).toEqual(['data.meses']);
    });
    it('con hasMonto exige monto; sin hasMonto es opcional', () => {
      expect(rutas(w, { on: true, meses: 3 })).toEqual(['data.monto']);
      const sin = item('window', 'restricciones', { buckets: [3] }, { on: true, meses: 3 });
      expect(rutas(sin, { on: true, meses: 3 })).toEqual([]);
      expect(rutas(sin, { on: true, meses: 3, monto: 5 })).toEqual([]);
    });
    describe('límites del monto', () => {
      const m = (data: Record<string, unknown>) => rutas(w, { on: true, meses: 3, monto: 100000, ...data });
      it('acepta límites válidos', () => {
        expect(m({ montoMax: 4000000 })).toEqual([]);
        expect(m({ montoMin: 50000, montoMax: 4000000 })).toEqual([]);
      });
      it('rechaza min >= max, negativo y no múltiplo de 50.000', () => {
        expect(m({ montoMin: 500000, montoMax: 500000 })).toEqual(['data.montoMax']);
        expect(m({ montoMin: -50000 })).toEqual(['data.montoMin']);
        expect(m({ montoMax: 4010000 })).toEqual(['data.montoMax']);
      });
      it('el monto debe estar en los límites efectivos y en el paso', () => {
        expect(m({ monto: 2500000 })).toEqual(['data.monto']);
        expect(m({ monto: 2500000, montoMax: 4000000 })).toEqual([]);
        expect(m({ monto: 125000 })).toEqual(['data.monto']);
        expect(m({ monto: 100000, montoMin: 150000 })).toEqual(['data.monto']);
      });
      it('sin hasMonto no se aceptan límites del monto', () => {
        const sin = item('window', 'restricciones', { buckets: [3] }, { on: true, meses: 3 });
        expect(rutas(sin, { on: true, meses: 3, montoMax: 4000000 })).toEqual(['data.montoMax']);
      });
    });
    it('buckets vacío = corte semanal: meses 0', () => {
      const semanal = item(
        'window',
        'restricciones',
        { buckets: [], hasMonto: true },
        { on: true, meses: 0, monto: 0 },
      );
      expect(rutas(semanal, { on: true, meses: 0, monto: 100000 })).toEqual([]);
      expect(rutas(semanal, { on: true, meses: 3, monto: 100000 })).toEqual(['data.meses']);
    });
  });

  describe('window con columnas', () => {
    const base = item('window', 'restricciones', { buckets: [3, 6], hasMonto: true }, { on: true, meses: 3, monto: 0 });
    const w = ItemConfigSchema.parse({ ...base, codigos: ['A_1', 'A_2_3', 'A_4_6'] });
    const con = (columnas: unknown) => rutas(w, { on: true, meses: 3, monto: 0, columnas });
    it('acepta un subconjunto, en cualquier orden', () => {
      expect(con(['A_1'])).toEqual([]);
      expect(con(['A_4_6', 'A_1'])).toEqual([]);
      expect(con(['A_1', 'A_2_3', 'A_4_6'])).toEqual([]);
    });
    it('rechaza columnas ajenas, repetidas o la lista vacía', () => {
      expect(con(['A_1', 'B_9'])).toEqual(['data.columnas']);
      expect(con(['a_1'])).toEqual(['data.columnas']); // comparación exacta
      expect(con(['A_1', 'A_1'])).toEqual(['data.columnas']);
      expect(con([])).toEqual(['data.columnas']);
    });
    it('los mensajes son claros', () => {
      const msg = (c: string[]) =>
        validarContraDefinicion(w, { on: true, meses: 3, monto: 0, columnas: c } as DataItem, HOY)[0]?.mensaje;
      expect(msg(['X'])).toBe('Hay columnas que no pertenecen a esta regla');
      expect(msg(['A_1', 'A_1'])).toBe('Hay columnas repetidas');
      expect(msg([])).toBe('Debe haber al menos una columna activa');
    });
  });

  describe('range', () => {
    const def = { fmt: 'x', min: 0, max: 100, step: 10 };
    const r = item('range', 'restricciones', def, { on: true, value: [10, 20] });
    it('restricción: dentro de límites y desde ≤ hasta', () => {
      expect(rutas(r, { on: true, value: [10, 10] })).toEqual([]);
      expect(rutas(r, { on: true, value: [30, 20] })).toEqual(['data.value']);
      expect(rutas(r, { on: true, value: [10, 110] })).toEqual(['data.value.1']);
      expect(rutas(r, { on: true, value: [15, 20] })).toEqual(['data.value.0']);
    });
    it('restricción: exige `on`; parámetro: lo rechaza', () => {
      expect(rutas(r, { value: [10, 20] })).toEqual(['data']);
      const p = item('range', 'parametros', { fmt: 'hour', min: 0, max: 23, step: 1 }, { value: [2, 17] });
      expect(rutas(p, { value: [2, 17] })).toEqual([]);
      expect(rutas(p, { on: true, value: [2, 17] })).toEqual(['data']);
      expect(rutas(p, { value: [2, 24] })).toEqual(['data']); // fuera de 0–23: lo frena la forma
    });
    it('parámetro de horas: fuera de 0–23 (según la definición) se rechaza', () => {
      const p = item('range', 'parametros', { fmt: 'hour', min: 0, max: 12, step: 1 }, { value: [2, 5] });
      expect(rutas(p, { value: [2, 17] })).toEqual(['data.value.1']);
    });
  });

  describe('proceso', () => {
    const p = item('proceso', 'proceso', {}, { activo: true, hasta: null });
    it('activo con hasta null', () => {
      expect(rutas(p, { activo: true, hasta: null })).toEqual([]);
      expect(rutas(p, { activo: true, hasta: '2026-12-01' })).toEqual(['data.hasta']);
    });
    it('detenido: hasta obligatoria, entre hoy y hoy + 7 días', () => {
      expect(rutas(p, { activo: false, hasta: null })).toEqual(['data.hasta']);
      expect(rutas(p, { activo: false, hasta: HOY })).toEqual([]);
      expect(rutas(p, { activo: false, hasta: '2026-11-17' })).toEqual([]);
      expect(rutas(p, { activo: false, hasta: '2026-11-18' })).toEqual(['data.hasta']);
      expect(rutas(p, { activo: false, hasta: '2026-12-31' })).toEqual(['data.hasta']);
      expect(rutas(p, { activo: false, hasta: '2026-11-09' })).toEqual(['data.hasta']);
    });
    it('detenido: los mensajes dicen el límite', () => {
      const msj = (hasta: string | null) =>
        validarContraDefinicion(p, { activo: false, hasta } as DataItem, HOY)[0]?.mensaje;
      expect(msj(null)).toBe('Indica hasta qué fecha se detiene (máximo 7 días)');
      expect(msj('2026-11-18')).toBe('La detención admite hasta 7 días');
      expect(msj('2026-11-09')).toBe('La fecha no puede ser anterior a hoy');
    });
  });

  describe('flag con columnas elegibles', () => {
    const f = item('flag', 'restricciones', { elegirColumnas: true }, { on: true, value: true }, [
      'A_1',
      'A_2_6',
      'A_7_12',
    ]);
    const con = (columnas: unknown) => rutas(f, { on: true, value: true, columnas });
    const msg = (columnas: string[]) =>
      validarContraDefinicion(f, { on: true, value: true, columnas } as DataItem, HOY)[0]?.mensaje;

    it('acepta un subconjunto (o todas) de las columnas de la regla', () => {
      expect(con(['A_2_6'])).toEqual([]);
      expect(con(['A_1', 'A_2_6', 'A_7_12'])).toEqual([]);
    });
    it('rechaza columnas ajenas, repetidas o la lista vacía', () => {
      expect(con(['B_9'])).toEqual(['data.columnas']);
      expect(con(['A_1', 'A_1'])).toEqual(['data.columnas']);
      expect(con([])).toEqual(['data.columnas']);
      expect(msg(['X'])).toBe('Hay columnas que no pertenecen a esta regla');
      expect(msg(['A_1', 'A_1'])).toBe('Hay columnas repetidas');
    });
    it('una regla sin `elegirColumnas` no admite columnas', () => {
      const solo = item('flag', 'restricciones', {}, { on: true, value: true }, ['A_1', 'A_2_6']);
      expect(rutas(solo, { on: true, value: true, columnas: ['A_1'] })).toEqual(['data.columnas']);
      expect(rutas(solo, { on: true, value: true })).toEqual([]);
    });
  });

  describe('date, lockwin, flag, literal, rango', () => {
    it('date: fecha o null', () => {
      const d = item('date', 'parametros', {}, { value: '2026-07-20' });
      expect(rutas(d, { value: null })).toEqual([]);
      expect(rutas(d, { value: '2026-02-30' })).toEqual(['data']);
      expect(rutas(d, { value: '20-07-2026' })).toEqual(['data']);
    });
    it('lockwin: horas 0–23 (puede cruzar medianoche)', () => {
      const l = item('lockwin', 'parametros', {}, { value: [23, 4] });
      expect(rutas(l, { value: [22, 3] })).toEqual([]);
      expect(rutas(l, { value: [5, 5] })).toEqual([]);
    });
    it('flag, literal y rango: validan solo la forma', () => {
      expect(rutas(item('flag', 'restricciones', {}, { on: true, value: true }), { on: false, value: false })).toEqual(
        [],
      );
      expect(rutas(item('literal', 'novedades', {}, { on: true }), { on: false })).toEqual([]);
      expect(rutas(item('literal', 'novedades', {}, { on: true }), { on: false, monto: 1 })).toEqual(['data']);
      expect(
        rutas(item('rango', 'novedades', {}, { on: true, monto: 5, meses: 3 }), { on: true, monto: 9, meses: 1 }),
      ).toEqual([]);
    });
  });

  it('los mensajes no incluyen el valor recibido', () => {
    const s = item('slider', 'restricciones', { fmt: 'clp', min: 0, max: 100, step: 1 }, { on: true, value: 1 });
    const [e] = validarContraDefinicion(s, { on: true, value: 987654 }, HOY);
    expect(e?.mensaje).not.toContain('987654');
  });
});

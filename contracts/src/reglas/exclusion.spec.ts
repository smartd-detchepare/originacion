import { describe, expect, it } from 'vitest';
import { textoExclusion, textoPlantilla, type ItemExclusion } from './exclusion.js';

const CAST = ['CAST_INT_1', 'CAST_INT_2_6', 'CAST_INT_7_12'];

describe('textoExclusion', () => {
  it('solo switch con varias columnas: las une con «o»', () => {
    const item: ItemExclusion = {
      tipo: 'flag',
      codigos: CAST,
      definicion: { excluye: { operador: '>', valor: 0 } },
      data: { value: true },
    };
    expect(textoExclusion(item)).toBe('Excluye si CAST_INT_1 > 0 o CAST_INT_2_6 > 0 o CAST_INT_7_12 > 0');
  });

  it('solo switch con comparador de igualdad', () => {
    const item: ItemExclusion = {
      tipo: 'flag',
      codigos: ['NORM_INT_1_3', 'NORM_INT_4_6'],
      definicion: { excluye: { operador: '=', valor: 1 } },
      data: {},
    };
    expect(textoExclusion(item)).toBe('Excluye si NORM_INT_1_3 = 1 o NORM_INT_4_6 = 1');
  });

  it('solo switch con columnas elegidas: solo las activas, en el orden de la regla', () => {
    const item: ItemExclusion = {
      tipo: 'flag',
      codigos: CAST,
      definicion: { excluye: { operador: '>', valor: 0 } },
      data: { value: true, columnas: ['CAST_INT_7_12', 'CAST_INT_1'] },
    };
    expect(textoExclusion(item)).toBe('Excluye si CAST_INT_1 > 0 o CAST_INT_7_12 > 0');
  });

  it('barra: usa el valor actual', () => {
    const item: ItemExclusion = {
      tipo: 'slider',
      codigos: ['RTA_FINAL_MONTO'],
      definicion: { fmt: 'clp', excluye: { operador: '<' } },
      data: { value: 2_100_000 },
    };
    expect(textoExclusion(item)).toBe('Excluye si RTA_FINAL_MONTO < $2.100.000');
  });

  it('ventana con monto: solo las columnas activas', () => {
    const item: ItemExclusion = {
      tipo: 'window',
      codigos: ['CMF_VENCIDO_TOTAL_1', 'VENC_CMF_2_6', 'VENC_CMF_7_12'],
      definicion: { hasMonto: true, excluye: { operador: '>' } },
      data: { monto: 50_000, columnas: ['CMF_VENCIDO_TOTAL_1', 'VENC_CMF_7_12'] },
    };
    expect(textoExclusion(item)).toBe('Excluye si CMF_VENCIDO_TOTAL_1 > $50.000 o VENC_CMF_7_12 > $50.000');
  });

  it('ventana sin columnas elegidas: todas', () => {
    const item: ItemExclusion = {
      tipo: 'window',
      codigos: ['A_1', 'A_2_6'],
      definicion: { hasMonto: true, excluye: { operador: '>' } },
      data: { monto: 0 },
    };
    expect(textoExclusion(item)).toBe('Excluye si A_1 > $0 o A_2_6 > $0');
  });

  it('sin comparador, sin columnas activas o de otro tipo: null', () => {
    expect(textoExclusion({ tipo: 'flag', codigos: CAST, definicion: {}, data: {} })).toBeNull();
    expect(
      textoExclusion({
        tipo: 'window',
        codigos: CAST,
        definicion: { hasMonto: true, excluye: { operador: '>' } },
        data: { monto: 0, columnas: [] },
      }),
    ).toBeNull();
    expect(
      textoExclusion({ tipo: 'range', codigos: CAST, definicion: { excluye: { operador: '>' } }, data: {} }),
    ).toBeNull();
  });
});

describe('textoPlantilla', () => {
  it('las semanales explican la condición de fechas', () => {
    expect(textoPlantilla({ plantilla: 'CMF_SEMANAL' })).toBe(
      'Solo si CMF_FECHA_PROCESO > CMF_FECHA_PROCESO_1 + 1 mes (el corte semanal es más nuevo que el mensual)',
    );
  });

  it('sin plantilla no hay condición adicional', () => {
    expect(textoPlantilla({})).toBeNull();
  });
});

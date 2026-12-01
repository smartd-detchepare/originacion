import { describe, expect, it } from 'vitest';
import { columnasActivas, mesHasta } from './columnas.js';

const codigos = ['X_1', 'X_2_6', 'X_7_12', 'X_13_24'];

describe('mesHasta', () => {
  it('lee el tramo del nombre de la columna', () => {
    expect(mesHasta('CAST_INT_2_6')).toBe(6);
    expect(mesHasta('CAST_INT_1')).toBe(1);
    expect(mesHasta('CMF_DEU_DIR_VEN')).toBeNull();
  });
});

describe('columnasActivas', () => {
  it('sin columnas: las que cubre la ventana', () => {
    expect(columnasActivas({ codigos, definicion: { buckets: [1, 6, 12, 24] }, data: { meses: 12 } })).toEqual([
      'X_1',
      'X_2_6',
      'X_7_12',
    ]);
  });

  it('corte semanal (sin buckets): todas', () => {
    expect(columnasActivas({ codigos, definicion: { buckets: [] }, data: { meses: 0 } })).toEqual(codigos);
    expect(columnasActivas({ codigos, definicion: {}, data: {} })).toEqual(codigos);
  });

  it('con columnas: las elegidas, en el orden de codigos, ignorando las ajenas y los meses', () => {
    expect(
      columnasActivas({
        codigos,
        definicion: { buckets: [1, 6, 12, 24] },
        data: { meses: 1, columnas: ['X_13_24', 'AJENA', 'X_2_6'] },
      }),
    ).toEqual(['X_2_6', 'X_13_24']);
  });
});

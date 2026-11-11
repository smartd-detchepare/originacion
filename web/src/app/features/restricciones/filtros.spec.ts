import { coincide, estaActiva, SIN_FILTROS, type FiltrosLista } from './filtros';
import { GRUPOS_RESTRICCION } from './grupos';
import { R_CASTIGO, R_EDAD, R_PEP, R_SEMANAL } from './restricciones.testing';

const TODAS = GRUPOS_RESTRICCION.map((g) => g.clave);
const f = (parcial: Partial<FiltrosLista>): FiltrosLista => ({ ...SIN_FILTROS, ...parcial });

describe('grupos de restricciones', () => {
  it('son los 6 del prototipo, en su orden y con sus textos', () => {
    expect(GRUPOS_RESTRICCION.map((g) => [g.clave, g.etiqueta])).toEqual([
      ['renta', 'Renta'],
      ['cmf', 'Comportamiento CMF (sistema financiero)'],
      ['semanal', 'CMF semanal'],
      ['interno', 'Comportamiento interno BICE'],
      ['politicas', 'Políticas y bloqueos'],
      ['perfil', 'Perfil'],
    ]);
  });
});

describe('coincide (filtros combinables)', () => {
  it('sin filtros coincide todo', () => {
    expect(coincide(R_PEP, R_PEP.data, SIN_FILTROS, TODAS)).toBe(true);
  });

  it('categorías: solo las elegidas; lista vacía no deja nada', () => {
    expect(coincide(R_PEP, R_PEP.data, f({ categorias: ['politicas'] }), TODAS)).toBe(true);
    expect(coincide(R_PEP, R_PEP.data, f({ categorias: ['cmf'] }), TODAS)).toBe(false);
    expect(coincide(R_PEP, R_PEP.data, f({ categorias: [] }), TODAS)).toBe(false);
  });

  it('estado usa el borrador, no el valor guardado', () => {
    expect(estaActiva({ on: true, value: true })).toBe(true);
    expect(coincide(R_PEP, R_PEP.data, f({ estado: 'on' }), TODAS)).toBe(false);
    expect(coincide(R_PEP, { on: true, value: true }, f({ estado: 'on' }), TODAS)).toBe(true);
    expect(coincide(R_PEP, R_PEP.data, f({ estado: 'off' }), TODAS)).toBe(true);
  });

  it('búsqueda por nombre o por código, sin distinguir mayúsculas ni espacios en los bordes', () => {
    expect(coincide(R_CASTIGO, R_CASTIGO.data, f({ busqueda: '  castigo ' }), TODAS)).toBe(true);
    expect(coincide(R_CASTIGO, R_CASTIGO.data, f({ busqueda: 'cast_cmf' }), TODAS)).toBe(true);
    expect(coincide(R_CASTIGO, R_CASTIGO.data, f({ busqueda: 'FECHA_NAC' }), TODAS)).toBe(false);
    expect(coincide(R_EDAD, R_EDAD.data, f({ busqueda: 'fecha_nac' }), TODAS)).toBe(true);
  });

  it('los tres filtros se combinan: deben cumplirse todos', () => {
    const filtros = f({ categorias: ['cmf', 'semanal'], estado: 'off', busqueda: 'cast' });
    expect(coincide(R_CASTIGO, R_CASTIGO.data, filtros, TODAS)).toBe(false); // activa
    expect(coincide(R_SEMANAL, R_SEMANAL.data, filtros, TODAS)).toBe(true);
    expect(coincide(R_PEP, R_PEP.data, filtros, TODAS)).toBe(false); // otra categoría
  });
});

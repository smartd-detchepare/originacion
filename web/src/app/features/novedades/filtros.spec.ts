import { coincide, SIN_FILTROS, type FiltrosLista } from '../restricciones/filtros';
import { agruparPorDiccionario, DICCIONARIOS, descripcionDiccionario } from './diccionarios';
import {
  N_BANCO_CUOTAS,
  N_BANCO_LIMITE,
  N_CMF_CONSUMO,
  N_CMF_TOTAL,
  N_COMERCIAL,
  N_ESTRATEGIA,
  N_RENTA_FALTA,
  NOVEDADES_DEMO,
} from './novedades.testing';

const TODAS = DICCIONARIOS.map((d) => d.clave);
const f = (parcial: Partial<FiltrosLista>): FiltrosLista => ({ ...SIN_FILTROS, ...parcial });
const nombres = (filtros: FiltrosLista) =>
  NOVEDADES_DEMO.filter((i) => coincide(i, i.data, filtros, TODAS)).map((i) => i.nombre);

describe('diccionarios', () => {
  it('son los 5 del prototipo y el adicional del BBP v1.2, en su orden y con sus descripciones', () => {
    expect(DICCIONARIOS.map((d) => [d.clave, d.descripcion])).toEqual([
      ['BANCO', 'Deuda en el banco'],
      ['CMF', 'Deuda en el sistema financiero'],
      ['ESTRATEGIA', 'Variables de filtros y modelos'],
      ['COMERCIAL', 'Datos comerciales'],
      ['RENTA', 'Diccionario de renta'],
      ['ADICIONAL', 'Diccionario adicional'],
    ]);
    expect(descripcionDiccionario('CMF')).toBe('Deuda en el sistema financiero');
    expect(descripcionDiccionario(null)).toBe('');
  });

  it('agruparPorDiccionario respeta el orden y omite los diccionarios vacíos', () => {
    const grupos = agruparPorDiccionario([N_RENTA_FALTA, N_CMF_TOTAL, N_BANCO_CUOTAS, N_CMF_CONSUMO]);
    expect(grupos.map((g) => [g.clave, g.items.map((i) => i.nombre)])).toEqual([
      ['BANCO', ['BCO_DEU_CON_CUO']],
      ['CMF', ['CMF_DEU_COM_1', 'CMF_DEU_CRE_CON']],
      ['RENTA', ['REN_NUEVA']],
    ]);
  });
});

describe('filtros de novedades (coincide)', () => {
  it('sin filtros coinciden todas', () => {
    expect(nombres(SIN_FILTROS).length).toBe(7);
  });

  it('categoría = diccionario', () => {
    expect(nombres(f({ categorias: ['BANCO'] }))).toEqual([N_BANCO_CUOTAS.nombre, N_BANCO_LIMITE.nombre]);
    expect(nombres(f({ categorias: [] }))).toEqual([]);
  });

  it('estado por activas e inactivas', () => {
    expect(nombres(f({ estado: 'off' }))).toEqual([N_CMF_CONSUMO.nombre, N_ESTRATEGIA.nombre, N_RENTA_FALTA.nombre]);
    expect(nombres(f({ estado: 'on' })).length).toBe(4);
  });

  it('búsqueda por nombre, código o uso (detalle)', () => {
    expect(nombres(f({ busqueda: 'cmf_deu' }))).toEqual([N_CMF_CONSUMO.nombre, N_CMF_TOTAL.nombre]);
    expect(nombres(f({ busqueda: 'recálculo' }))).toEqual([N_BANCO_CUOTAS.nombre, N_BANCO_LIMITE.nombre]);
    expect(nombres(f({ busqueda: 'productos' }))).toEqual([N_COMERCIAL.nombre]);
  });

  it('los tres filtros se combinan', () => {
    expect(nombres(f({ categorias: ['CMF', 'BANCO'], estado: 'on', busqueda: 'deu' }))).toEqual([
      N_BANCO_CUOTAS.nombre,
      N_BANCO_LIMITE.nombre,
      N_CMF_TOTAL.nombre,
    ]);
  });
});

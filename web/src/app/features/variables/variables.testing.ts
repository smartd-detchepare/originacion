import type { Variable, VariablesRespuesta } from '@originacion/contracts';

// Apoyo para las pruebas (no se usa en la aplicación).

export function variableDemo(id: string, parcial: Partial<Variable> = {}): Variable {
  return {
    id,
    codigo: `COD_${id.toUpperCase()}`,
    nombre: `Variable ${id}`,
    diccionario: 'BANCO',
    tipo: 'literal',
    descripcion: `Descripción de ${id}`,
    activa: true,
    version: 1,
    creadoEn: '2026-07-10T14:00:00.000Z',
    actualizadoEn: '2026-07-10T14:00:00.000Z',
    actualizadoPor: 'luis.perez@demo.local',
    ...parcial,
  };
}

export const V_CUOTAS = variableDemo('a1', {
  codigo: 'BCO_DEU_CON_CUO',
  nombre: 'Deuda de consumo en cuotas',
  descripcion: 'Saldo de deuda de consumo con cuotas en el banco',
});
export const V_MORA = variableDemo('b2', {
  codigo: 'CMF_MORA_90',
  nombre: 'Mora CMF a 90 días',
  diccionario: 'CMF',
  tipo: 'rango',
  descripcion: '',
  activa: false,
  version: 3,
});
export const V_RENTA = variableDemo('c3', {
  codigo: 'REN_PROM_6M',
  nombre: 'Renta promedio 6 meses',
  diccionario: 'RENTA',
  tipo: 'rango',
});

export const LISTA_DEMO: readonly Variable[] = [V_CUOTAS, V_MORA, V_RENTA];

export function respuestaLista(items: readonly Variable[] = LISTA_DEMO): VariablesRespuesta {
  return { items: [...items], total: items.length };
}

export const LOTE_ID = '3f2b8c1e-5d4a-4b7e-9a10-2c6d8e0f1a23';

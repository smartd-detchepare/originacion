import type { ColumnaMetadataCatalogo, VariablesRespuesta } from '@originacion/contracts';

// Apoyo para las pruebas (no se usa en la aplicación).

export function columnaDemo(
  tabla: string,
  columna: string,
  parcial: Partial<ColumnaMetadataCatalogo> = {},
): ColumnaMetadataCatalogo {
  return {
    tabla,
    columna,
    posicion: 1,
    tipoDato: 'STRING',
    anulable: true,
    descripcion: `Descripción de ${columna}`,
    fechaCarga: '2026-07-10T14:00:00.000Z',
    enRestriccion: false,
    enNovedad: false,
    ...parcial,
  };
}

export const C_CUOTAS = columnaDemo('BANCO', 'BCO_DEU_CON_CUO', {
  tipoDato: 'INT64',
  anulable: false,
  descripcion: 'Saldo de deuda de consumo con cuotas en el banco',
  enRestriccion: true,
  enNovedad: true,
});
export const C_MORA = columnaDemo('CMF', 'CMF_MORA_90', {
  posicion: null,
  tipoDato: null,
  anulable: null,
  descripcion: null,
  fechaCarga: null,
});
export const C_RENTA = columnaDemo('RENTA', 'REN_PROM_6M', { tipoDato: 'FLOAT64', anulable: true });

export const LISTA_DEMO: readonly ColumnaMetadataCatalogo[] = [C_CUOTAS, C_MORA, C_RENTA];

export const TABLAS_DEMO = [
  { tabla: 'BANCO', total: 2 },
  { tabla: 'CMF', total: 3 },
  { tabla: 'RENTA', total: 4 },
];

export function respuestaLista(
  items: readonly ColumnaMetadataCatalogo[] = LISTA_DEMO,
  tablas = TABLAS_DEMO,
): VariablesRespuesta {
  return { items: [...items], total: items.length, tablas: [...tablas] };
}

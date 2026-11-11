import type { ConfiguracionRespuesta, ItemConfig } from '@originacion/contracts';
import { P_FULL, PROCESO, R_RENTA, respuestaDemo } from '../../state/configuracion.testing';

// Apoyo para las pruebas (no se usa en la aplicación): una muestra de novedades de varios diccionarios.

const AUTOR = { por: 'ana.rojas@demo.local', porNombre: 'Ana Rojas', en: '2026-07-10T14:00:00.000Z', version: 3 };

function novedad(
  grupo: string,
  codigo: string,
  detalle: string,
  extra: { monto?: number; inactiva?: boolean; missing?: boolean; on?: boolean } = {},
): ItemConfig {
  const base = {
    id: `n_${codigo}`,
    seccion: 'novedades' as const,
    grupo,
    nombre: codigo,
    codigos: [codigo],
    orden: 0,
    ...AUTOR,
  };
  const definicion = { detalle, missing: !!extra.missing, inactiva: !!extra.inactiva };
  return extra.monto
    ? {
        ...base,
        tipo: 'rango',
        definicion,
        data: { on: extra.on ?? !extra.inactiva, monto: extra.monto, meses: 1 },
      }
    : { ...base, tipo: 'literal', definicion, data: { on: extra.on ?? !extra.missing } };
}

export const N_BANCO_CUOTAS = novedad('BANCO', 'BCO_DEU_CON_CUO', 'Recálculo Oferta', { monto: 500000 });
export const N_BANCO_LIMITE = novedad('BANCO', 'BCO_DEU_CON_TAR_D', 'Recálculo Límite');
export const N_CMF_CONSUMO = novedad('CMF', 'CMF_DEU_CRE_CON', 'Endeudamiento Consumo', {
  monto: 5000000,
  inactiva: true,
});
export const N_CMF_TOTAL = novedad('CMF', 'CMF_DEU_COM_1', 'Endeudamiento Total');
export const N_ESTRATEGIA = novedad('ESTRATEGIA', 'EST_SEGMENTO', 'Segmento comercial', { monto: 100000, on: false });
export const N_COMERCIAL = novedad('COMERCIAL', 'COM_PRODUCTOS', 'Productos contratados');
export const N_RENTA_FALTA = novedad('RENTA', 'REN_NUEVA', 'Renta líquida', { missing: true });

/** 7 novedades en los 5 diccionarios: activas 4 (BANCO 2/2, CMF 1/2, ESTRATEGIA 0/1, COMERCIAL 1/1, RENTA 0/1). */
export const NOVEDADES_DEMO: readonly ItemConfig[] = [
  N_BANCO_CUOTAS,
  N_BANCO_LIMITE,
  N_CMF_CONSUMO,
  N_CMF_TOTAL,
  N_ESTRATEGIA,
  N_COMERCIAL,
  N_RENTA_FALTA,
];

export function respuestaConNovedades(): ConfiguracionRespuesta {
  return respuestaDemo({ items: [R_RENTA, ...NOVEDADES_DEMO, P_FULL, PROCESO] });
}

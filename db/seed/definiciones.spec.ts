import { DataPorTipo, DefinicionPorTipo, ItemConfigSchema } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import { FILTROS, PARAMETROS, PROCESO, type FiltroSemilla } from './definiciones.ts';

/** Cuenta los filtros que cumplen `clave(f) === valor`, agrupados por la clave. */
function contarPor(filtros: FiltroSemilla[], clave: (f: FiltroSemilla) => string): Record<string, number> {
  const conteo: Record<string, number> = {};
  for (const f of filtros) conteo[clave(f)] = (conteo[clave(f)] ?? 0) + 1;
  return conteo;
}

const restricciones = FILTROS.filter((f) => f.etapa === 'RESTRICCION');
const novedades = FILTROS.filter((f) => f.etapa === 'NOVEDAD');

describe('definiciones iniciales (doc 04, carga inicial)', () => {
  it('tiene 16 restricciones y 139 novedades', () => {
    expect(restricciones).toHaveLength(16);
    expect(novedades).toHaveLength(139);
  });

  it('tiene 3 parámetros de negocio y el estado del proceso', () => {
    expect(PARAMETROS).toHaveLength(3);
    expect(PROCESO.id).toBe('proceso');
    expect(PROCESO.tipo).toBe('proceso');
  });

  it('las restricciones son la lista final del doc 18, en ese orden', () => {
    expect(restricciones.map((f) => f.id)).toEqual([
      'r_renta_min',
      'r_cast_dir_cmf',
      'r_venc_dir_cmf',
      'r_mora_dir_cmf',
      'r_cast_ind_cmf',
      'r_venc_ind_cmf',
      'r_norm',
      'r_cast_int',
      'r_venc_int',
      'r_mora_int',
      'r_rene',
      'r_mora_sem',
      'r_venc_sem',
      'r_cast_sem',
      'r_venc_ind_sem',
      'r_cast_ind_sem',
    ]);
  });

  it('reparte las restricciones por tipo: slider 1, window 5, flag 10', () => {
    expect(contarPor(restricciones, (f) => f.tipo)).toEqual({ slider: 1, window: 5, flag: 10 });
  });

  it('reparte las restricciones por grupo: renta 1, cmf 5, semanal 5, interno 5', () => {
    expect(contarPor(restricciones, (f) => f.grupo)).toEqual({ renta: 1, cmf: 5, semanal: 5, interno: 5 });
  });

  it('todas parten encendidas, tienen comparador y ninguna está pendiente', () => {
    for (const f of restricciones) {
      expect(f.activo, f.id).toBe(true);
      expect(f.definicion['excluye'], f.id).toBeDefined();
      expect(f.definicion['pending'], f.id).toBeUndefined();
    }
  });

  it('la renta parte en 2.100.000 y las ventanas con monto en 0 con todas sus columnas activas', () => {
    expect(restricciones[0]?.valor).toEqual({ value: 2100000 });
    for (const f of restricciones.filter((x) => x.tipo === 'window')) {
      expect(f.valor['monto'], f.id).toBe(0);
      expect(f.valor['columnas'], f.id).toEqual(f.codigos);
    }
  });

  it('solo switch: flag con el valor fijo en `excluye`; las semanales llevan la plantilla y su texto de fecha', () => {
    const flags = restricciones.filter((f) => f.tipo === 'flag');
    for (const f of flags) expect(f.definicion['excluye'], f.id).toMatchObject({ valor: expect.any(Number) });
    const semanales = restricciones.filter((f) => f.grupo === 'semanal');
    for (const f of semanales) {
      expect(f.definicion['plantilla'], f.id).toBe('CMF_SEMANAL');
      expect(f.definicion['desc'], f.id).toContain('informe semanal de la CMF');
      expect(f.definicion['desc'], f.id).not.toContain('CMF_FECHA');
      expect(f.codigos.some((c) => c.startsWith('CMF_FECHA'))).toBe(false);
    }
    expect(restricciones.find((f) => f.id === 'r_venc_ind_sem')?.codigos).toEqual(['CMF_DEU_IND_VEN']);
    expect(restricciones.find((f) => f.id === 'r_cast_ind_sem')?.codigos).toEqual(['CMF_SDO_CAS_IND']);
  });

  it('las restricciones llevan el nombre del BBP v1.2', () => {
    expect(restricciones.map((f) => f.nombre)).toEqual([
      'Nivel de Renta',
      'Castigo Directo 60M',
      'Vencido Directo 36M',
      'Moroso Directo 1M',
      'Castigo Indirecto 12M',
      'Vencido Indirecto 1M',
      'Normalización, últimos 6 meses',
      'Castigos internos, últimos 60 meses',
      'Vencido interno, últimos 36 meses',
      'Moroso interno 1 mes',
      'Renegociado, últimos 6 meses',
      'Mora CMF Semanal',
      'Vencida CMF Semanal',
      'Castigo CMF Semanal',
      'Vencido Indirecto CMF Semanal',
      'Castigo Indirecto CMF Semanal',
    ]);
  });

  it('solo Normalización, Castigos internos, Vencido interno y Renegociado dejan elegir columnas', () => {
    const conElegir = restricciones.filter((f) => f.definicion['elegirColumnas'] === true).map((f) => f.id);
    expect(conElegir).toEqual(['r_norm', 'r_cast_int', 'r_venc_int', 'r_rene']);
    for (const f of restricciones.filter((x) => x.definicion['elegirColumnas'] === true)) {
      expect(f.tipo, f.id).toBe('flag');
      expect(f.codigos.length, f.id).toBeGreaterThanOrEqual(2);
      expect(f.valor['columnas'], f.id).toBeUndefined();
    }
  });

  it('reparte las novedades por tipo: literal 134, rango 5', () => {
    expect(contarPor(novedades, (f) => f.tipo)).toEqual({ literal: 134, rango: 5 });
  });

  it('reparte las novedades por diccionario: BANCO 8, CMF 13, ESTRATEGIA 93, COMERCIAL 8, RENTA 4, ADICIONAL 13', () => {
    expect(contarPor(novedades, (f) => f.grupo)).toEqual({
      BANCO: 8,
      CMF: 13,
      ESTRATEGIA: 93,
      COMERCIAL: 8,
      RENTA: 4,
      ADICIONAL: 13,
    });
  });

  it('BANCO: las 4 con rango llevan la regla del BBP; las demás no', () => {
    const banco = novedades.filter((f) => f.grupo === 'BANCO');
    const conRegla = banco.filter((f) => f.definicion['regla'] !== undefined).map((f) => f.nombre);
    expect(conRegla).toEqual(['BCO_DEU_CON_CUO', 'BCO_DEU_CON_TAR_P', 'BCO_DEU_CON_TAR_D', 'BCO_DEU_CON_LIN']);
    expect(novedades.find((f) => f.id === 'n_BCO_DEU_CON_TAR_P')?.definicion['regla']).toBe(
      'Recalcular si (BCO_DEU_CON_TAR_P - BCO_DEU_CON_TAR_1) > M$500 y BCO_FECHA_PROCESO > BCO_FECHA_PROCESO_1 + 1 mes',
    );
  });

  it('COMERCIAL y RENTA siguen el orden y el detalle del BBP v1.2', () => {
    const resumen = (g: string): [string, unknown][] =>
      novedades.filter((f) => f.grupo === g).map((f) => [f.nombre, f.definicion['detalle']]);
    expect(resumen('COMERCIAL')).toEqual([
      ['TIPO_RENTA', 'Cálculo de la oferta'],
      ['CUPO_NACIONAL', 'Recálculo Oferta'],
      ['CUPO_INTERNAC', 'Recálculo Oferta'],
      ['FUNCIONARIO_GRUPO', ''],
      ['SEGMENTO_QP', 'Recálculo Endeudamiento Consumo'],
      ['CUPO_LINEA_CREDITO', 'Cupo de la línea de crédito'],
      ['RENTA_PAS', 'Renta pas del cliente'],
      ['PATRIMONIO', ''],
    ]);
    expect(resumen('RENTA').map(([n]) => n)).toEqual([
      'RTA_DIGITAL_1_6_MONTO',
      'RTA_FINAL_MONTO',
      'RTA_SIMUL_RENTA',
      'RTA_EVAL_1_6_MONTO',
    ]);
    for (const quitada of ['PAU_REN_LIQ_UF', 'SEGMENTO', 'RTA_FINAL_TIPO'])
      expect(
        novedades.some((f) => f.nombre === quitada),
        quitada,
      ).toBe(false);
  });

  it('ADICIONAL: 13 variables «Por definir», apagadas y marcadas como inexistentes', () => {
    const adicional = novedades.filter((f) => f.grupo === 'ADICIONAL');
    expect(adicional).toHaveLength(13);
    for (const f of adicional) {
      expect(f.activo, f.id).toBe(false);
      expect(f.tipo, f.id).toBe('literal');
      expect(f.definicion, f.id).toMatchObject({ detalle: 'Por definir', regla: 'Por definir', missing: true });
    }
    expect(adicional.map((f) => f.nombre)).toContain('CLASIFICACION_SCORE');
  });

  it('tiene ids únicos y orden igual a la posición dentro de cada etapa', () => {
    expect(new Set(FILTROS.map((f) => f.id)).size).toBe(FILTROS.length);
    restricciones.forEach((f, i) => expect(f.orden).toBe(i));
    novedades.forEach((f, i) => expect(f.orden).toBe(i));
  });
});

/** Ítem completo como lo ve la API: `data` = `{ on: activo, ...valor }` en filtros; sin `on` en parámetros y proceso. */
const items = [
  ...restricciones.map((f) => ({ seccion: 'restricciones', f, data: { on: f.activo, ...f.valor } })),
  ...novedades.map((f) => ({ seccion: 'novedades', f, data: { on: f.activo, ...f.valor } })),
  ...PARAMETROS.map((f) => ({ seccion: 'parametros', f, data: { ...f.valor } })),
  { seccion: 'proceso', f: PROCESO, data: { ...PROCESO.valor } },
].map(({ seccion, f, data }) => ({
  id: f.id,
  tipo: f.tipo,
  definicion: f.definicion,
  data,
  item: {
    id: f.id,
    seccion,
    grupo: 'grupo' in f ? f.grupo : null,
    nombre: f.nombre,
    codigos: f.codigos,
    tipo: f.tipo,
    definicion: f.definicion,
    data,
    orden: f.orden,
    version: 1,
    por: 'carga-inicial',
    porNombre: 'Carga inicial',
    en: '2026-01-01T00:00:00Z',
  },
}));

describe('definiciones iniciales cumplen los esquemas de @originacion/contracts', () => {
  it('cubre los 159 ítems (16 + 139 + 3 + 1)', () => {
    expect(items).toHaveLength(159);
  });

  it.each(items)(
    '$id ($tipo): definición, data e ítem completo son válidos',
    ({ id, tipo, definicion, data, item }) => {
      const def = DefinicionPorTipo[tipo].safeParse(definicion);
      expect(def.success, `${id} definicion: ${def.error?.message}`).toBe(true);
      const dat = DataPorTipo[tipo].safeParse(data);
      expect(dat.success, `${id} data: ${dat.error?.message}`).toBe(true);
      const cfg = ItemConfigSchema.safeParse(item);
      expect(cfg.success, `${id} item: ${cfg.error?.message}`).toBe(true);
    },
  );
});

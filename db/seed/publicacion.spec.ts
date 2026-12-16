import { construirPropuesta, type ColumnaMetadata, type ItemConfig } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import { tablasBice } from './bice.ts';
import { FILTROS, PARAMETROS, PROCESO } from './definiciones.ts';
import { itemConfigDe } from './items.ts';

/** La traducción vive en contracts (con sus pruebas); aquí se comprueba contra la carga inicial real. */
const metadata = (tablasBice()[0]?.filas ?? []) as unknown as ColumnaMetadata[];
const AUDIT = { version: 1, actualizadoPor: 'carga-inicial', actualizadoEn: '2026-11-26T12:00:00Z' };
const filtros: ItemConfig[] = FILTROS.map((f) => itemConfigDe({ ...f, ...AUDIT }));
const parametros: ItemConfig[] = [...PARAMETROS, PROCESO].map((p) => itemConfigDe({ ...p, ...AUDIT }));

function propuesta(extra: { parametros?: ItemConfig[]; hoy?: string } = {}) {
  return construirPropuesta({
    filtros,
    parametros: extra.parametros ?? parametros,
    excepciones: [{ rut: '9876543-k', tipo: 'NUNCA', motivo: 'Fraude', vigenteHasta: null, ...AUDIT }],
    metadata,
    hoy: extra.hoy ?? '2026-11-26',
  });
}

const condiciones = (p: ReturnType<typeof propuesta>, regla: string) =>
  p.condiciones.filter((c) => c['regla_id'] === regla);

describe('construirPropuesta desde la carga inicial del mantenedor', () => {
  const p = propuesta();

  it('publica 16 reglas, sin ninguna eliminada, y todas las condiciones apuntan a la metadata', () => {
    expect(p.reglas).toHaveLength(16);
    for (const id of ['r_renta_vig', 'r_edad', 'r_extranjero', 'r_reserva', 'r_antig_cmf']) {
      expect(p.reglas.some((r) => r['regla_id'] === id)).toBe(false);
    }
    const existe = new Set(metadata.map((m) => `${m.NOMBRE_TABLA}.${m.NOMBRE_COLUMNA}`));
    for (const c of p.condiciones)
      expect(existe.has(`${String(c['nombre_tabla'])}.${String(c['nombre_columna'])}`)).toBe(true);
  });

  it('ventana con monto: una condición <= monto por cada columna activa', () => {
    const castigo = condiciones(p, 'r_cast_dir_cmf');
    expect(castigo).toHaveLength(7);
    expect(castigo[0]).toMatchObject({
      nombre_tabla: 'CMF',
      nombre_columna: 'CMF_SDO_CAS_DIR_1',
      operador: '<=',
      valor_corte: '0',
      nulo_cumple: true,
    });
    expect(condiciones(p, 'r_venc_sem')).toHaveLength(2);
  });

  it('solo switch: <= 0 para los que excluyen con > 0 y <> 1 para las marcas', () => {
    expect(condiciones(p, 'r_cast_int')).toHaveLength(7);
    expect(condiciones(p, 'r_cast_int').every((c) => c['operador'] === '<=' && c['valor_corte'] === '0')).toBe(true);
    expect(condiciones(p, 'r_norm').map((c) => [c['operador'], c['valor_corte']])).toEqual([
      ['<>', '1'],
      ['<>', '1'],
    ]);
  });

  it('las 5 semanales salen con CMF_SEMANAL y el resto con CONDICIONES', () => {
    const tipos = p.reglas.map((r) => [r['regla_id'], r['tipo_regla']]);
    expect(tipos.filter(([, t]) => t === 'CMF_SEMANAL').map(([id]) => id)).toEqual([
      'r_mora_sem',
      'r_venc_sem',
      'r_cast_sem',
      'r_venc_ind_sem',
      'r_cast_ind_sem',
    ]);
    expect(tipos.filter(([, t]) => t === 'CONDICIONES')).toHaveLength(11);
  });

  it('renta: condición simple RTA_FINAL_MONTO >= valor y parámetro de compatibilidad', () => {
    expect(p.reglas.find((r) => r['regla_id'] === 'r_renta_min')).toMatchObject({
      tipo_regla: 'CONDICIONES',
      aplica_a: 'PROSPECTO',
    });
    expect(condiciones(p, 'r_renta_min')).toEqual([
      expect.objectContaining({
        nombre_tabla: 'RENTA',
        nombre_columna: 'RTA_FINAL_MONTO',
        operador: '>=',
        valor_corte: '2100000',
        nulo_cumple: true,
      }),
    ]);
    const params = Object.fromEntries(p.parametros.map((x) => [x['parametro'], x['valor']]));
    expect(params).toMatchObject({ MONTO_EXCLUSION_PROSPECTO: '2100000' });
    expect(params).not.toHaveProperty('DIAS_VIGENCIA_RENTA_INGRESADA');
  });

  it('todas las reglas se pueden traducir: sin observaciones de reglas', () => {
    expect(p.observaciones.filter((o) => o.startsWith('r_'))).toEqual([]);
  });

  it('novedades: solo las que están en la metadata', () => {
    // 139 novedades: salen las 13 del diccionario adicional y RTA_SIMUL_RENTA (no están en la metadata).
    expect(p.novedades).toHaveLength(125);
    expect(p.observaciones.filter((o) => o.startsWith('Novedad'))).toHaveLength(14);
  });

  it('excepciones: separa RUT y DV, y con incluir.excepciones=false no se publican', () => {
    expect(p.excepciones).toEqual([expect.objectContaining({ rut: 9876543, dv: 'K', decision: 'NUNCA' })]);
    const sin = construirPropuesta({
      filtros,
      parametros,
      excepciones: [{ rut: '9876543-K', tipo: 'NUNCA', motivo: 'x', vigenteHasta: null, ...AUDIT }],
      metadata,
      hoy: '2026-11-26',
      incluir: { excepciones: false },
    });
    expect(sin.excepciones).toEqual([]);
  });
});

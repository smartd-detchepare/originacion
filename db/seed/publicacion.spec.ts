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

  it('publica 29 reglas (la vigencia de renta pasa a parámetro) y todas las condiciones apuntan a la metadata', () => {
    expect(p.reglas).toHaveLength(29);
    expect(p.reglas.some((r) => r['regla_id'] === 'r_renta_vig')).toBe(false);
    const existe = new Set(metadata.map((m) => `${m.NOMBRE_TABLA}.${m.NOMBRE_COLUMNA}`));
    for (const c of p.condiciones)
      expect(existe.has(`${String(c['nombre_tabla'])}.${String(c['nombre_columna'])}`)).toBe(true);
  });

  it('ventana con monto: una condición <= monto por columna dentro de los meses', () => {
    const castigo = condiciones(p, 'r_cast_dir_cmf');
    expect(castigo).toHaveLength(7);
    expect(castigo[0]).toMatchObject({
      nombre_tabla: 'CMF',
      nombre_columna: 'CMF_SDO_CAS_DIR_1',
      operador: '<=',
      valor_corte: '0',
      nulo_cumple: true,
    });
    expect(condiciones(p, 'r_cesante').map((c) => c['nombre_columna'])).not.toContain('BLOQ_CESANTE_GESTION_COM_13_24');
    expect(condiciones(p, 'r_venc_sem')).toHaveLength(2);
  });

  it('ventana sin monto y marcas: <> 1', () => {
    expect(condiciones(p, 'r_norm').map((c) => c['operador'])).toEqual(['<>', '<>']);
    expect(condiciones(p, 'r_extranjero')).toEqual([
      expect.objectContaining({ nombre_columna: 'EXTRANJERO', operador: '<>', valor_corte: '1' }),
    ]);
  });

  it('edad usa COMERCIAL.EDAD con BETWEEN', () => {
    expect(condiciones(p, 'r_edad')).toEqual([
      expect.objectContaining({
        nombre_tabla: 'COMERCIAL',
        nombre_columna: 'EDAD',
        operador: 'BETWEEN',
        valor_corte: '18',
        valor_corte_hasta: '75',
        nulo_cumple: false,
      }),
    ]);
  });

  it('renta del prospecto: regla con plantilla y sus parámetros', () => {
    expect(p.reglas.find((r) => r['regla_id'] === 'r_renta_min')).toMatchObject({
      tipo_regla: 'RENTA_PROSPECTO',
      aplica_a: 'PROSPECTO',
    });
    expect(condiciones(p, 'r_renta_min')).toHaveLength(0);
    const params = Object.fromEntries(p.parametros.map((x) => [x['parametro'], x['valor']]));
    expect(params).toMatchObject({ MONTO_EXCLUSION_PROSPECTO: '2200000', DIAS_VIGENCIA_RENTA_INGRESADA: '62' });
  });

  it('reglas sin columna en la metadata o sin traducción quedan como observación', () => {
    expect(p.observaciones.filter((o) => o.startsWith('r_')).map((o) => o.split(' ')[0])).toEqual([
      'r_tc_onb',
      'r_reserva',
      'r_uso_linea',
      'r_antig_cmf',
    ]);
    expect(p.reglas.find((r) => r['regla_id'] === 'r_reserva')?.['efecto_oferta']).toBe('MANTENER');
  });

  it('novedades: solo las que están en la metadata', () => {
    expect(p.novedades).toHaveLength(123);
    expect(p.observaciones.filter((o) => o.startsWith('Novedad'))).toHaveLength(2);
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

import { describe, expect, it } from 'vitest';
import { tablasBice } from './bice.ts';
import { FILTROS, PARAMETROS, PROCESO } from './definiciones.ts';
import { construirPropuesta, mesHasta, sumarDias, type ColumnaMetadata, type ParametroEntrada } from './propuesta.ts';

const metadata = (tablasBice()[0]?.filas ?? []) as unknown as ColumnaMetadata[];
const AUDIT = { actualizadoPor: 'carga-inicial', actualizadoEn: '2026-11-26T12:00:00Z' };
const filtros = FILTROS.map((f) => ({ ...f, version: 1, ...AUDIT }));
const parametros: ParametroEntrada[] = [...PARAMETROS, PROCESO].map((p) => ({ id: p.id, valor: p.valor, ...AUDIT }));

function propuesta(extra: { parametros?: ParametroEntrada[]; hoy?: string } = {}) {
  return construirPropuesta({
    filtros,
    parametros: extra.parametros ?? parametros,
    excepciones: [{ rut: '9876543-k', tipo: 'NUNCA', motivo: 'Fraude', vigenteHasta: null, ...AUDIT }],
    metadata,
    hoy: extra.hoy ?? '2026-11-26',
  });
}

function condiciones(p: ReturnType<typeof propuesta>, regla: string) {
  return p.condiciones.filter((c) => c['regla_id'] === regla);
}

describe('mesHasta y sumarDias', () => {
  it('leen el tramo del nombre de la columna', () => {
    expect(mesHasta('CAST_INT_2_6')).toBe(6);
    expect(mesHasta('CAST_INT_1')).toBe(1);
    expect(mesHasta('CMF_DEU_DIR_VEN')).toBeNull();
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
  });
});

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
    // 12 meses: deja fuera los tramos 13_24 en adelante
    expect(condiciones(p, 'r_cesante').map((c) => c['nombre_columna'])).not.toContain('BLOQ_CESANTE_GESTION_COM_13_24');
    // Semanal, sin tramos: todas las columnas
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

  it('excepciones: separa RUT y DV', () => {
    expect(p.excepciones).toEqual([expect.objectContaining({ rut: 9876543, dv: 'K', decision: 'NUNCA' })]);
  });
});

describe('control del envío', () => {
  const con = (proceso: Record<string, unknown>, full: string | null) =>
    propuesta({
      parametros: [
        { id: 'proceso', valor: proceso, ...AUDIT },
        { id: 'p_full', valor: { value: full }, ...AUDIT },
      ],
    }).control;

  it('operación normal: una fila desde hoy', () => {
    expect(con({ activo: true, hasta: null }, null)).toEqual([
      expect.objectContaining({ fecha_desde: '2026-11-26', solicitar_pausa: false, tipo_envio: 'NORMAL' }),
    ]);
  });

  it('pausa hasta una fecha y full: una fila por tramo', () => {
    expect(
      con({ activo: false, hasta: '2026-11-28' }, '2026-11-30').map((f) => [
        f['fecha_desde'],
        f['solicitar_pausa'],
        f['tipo_envio'],
      ]),
    ).toEqual([
      ['2026-11-26', true, 'MASIVO'],
      ['2026-11-29', false, 'MASIVO'],
      ['2026-12-01', false, 'NORMAL'],
    ]);
  });
});

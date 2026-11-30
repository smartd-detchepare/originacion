import { describe, expect, it } from 'vitest';
import { condicionSql, generarWhere, literal, type EntradaWhere, type FilaReglaVigente } from './where.ts';

function regla(parcial: Partial<FilaReglaVigente>): FilaReglaVigente {
  return {
    regla_id: 'r_x',
    version: 1,
    nombre: 'Regla',
    descripcion: null,
    tipo_regla: 'CONDICIONES',
    aplica_a: 'AMBOS',
    motivo_exclusion: 'Motivo',
    efecto_oferta: 'DAR_DE_BAJA',
    condicion_id: 1,
    nombre_tabla: 'CMF',
    nombre_columna: 'CMF_SDO_CAS_DIR',
    tipo_dato: 'NUMERIC',
    operador: '<=',
    valor_corte: '0',
    valor_corte_hasta: null,
    nulo_cumple: true,
    ...parcial,
  };
}

function entrada(parcial: Partial<EntradaWhere>): EntradaWhere {
  return {
    fecha: '2026-11-26',
    reglas: [],
    novedades: [],
    excepciones: [],
    parametros: {},
    control: null,
    incluirNovedades: false,
    ...parcial,
  };
}

describe('literal', () => {
  it('números sin comillas, texto escapado, fechas tipadas', () => {
    expect(literal('20', 'INT64')).toBe('20');
    expect(literal("D'x", 'STRING')).toBe("'D\\'x'");
    expect(literal('2026-01-01', 'DATETIME')).toBe("DATETIME '2026-01-01'");
    expect(() => literal('abc', 'NUMERIC')).toThrow();
  });
});

describe('condicionSql', () => {
  const base = { nombre_tabla: 'COMERCIAL', nombre_columna: 'EDAD', tipo_dato: 'INT64', valor_corte_hasta: null };
  it('cada operador', () => {
    expect(condicionSql({ ...base, operador: '>', valor_corte: '20', nulo_cumple: false })).toBe('COMERCIAL.EDAD > 20');
    expect(condicionSql({ ...base, operador: '<=', valor_corte: '0', nulo_cumple: true })).toBe(
      '(COMERCIAL.EDAD IS NULL OR COMERCIAL.EDAD <= 0)',
    );
    expect(
      condicionSql({ ...base, operador: 'BETWEEN', valor_corte: '18', valor_corte_hasta: '75', nulo_cumple: false }),
    ).toBe('COMERCIAL.EDAD BETWEEN 18 AND 75');
    expect(condicionSql({ ...base, operador: 'IN', valor_corte: '1, 2', nulo_cumple: false })).toBe(
      'COMERCIAL.EDAD IN (1, 2)',
    );
    expect(condicionSql({ ...base, operador: 'IS_NOT_NULL', valor_corte: null, nulo_cumple: true })).toBe(
      'COMERCIAL.EDAD IS NOT NULL',
    );
    expect(() => condicionSql({ ...base, operador: 'LIKE', valor_corte: 'x', nulo_cumple: false })).toThrow();
  });
});

describe('generarWhere', () => {
  it('une las condiciones de una regla y las reglas con AND', () => {
    const { sql } = generarWhere(
      entrada({
        reglas: [
          regla({}),
          regla({ condicion_id: 2, nombre_columna: 'CMF_SDO_CAS_DIR_1' }),
          regla({
            regla_id: 'r_y',
            nombre_tabla: 'COMERCIAL',
            nombre_columna: 'EDAD',
            tipo_dato: 'INT64',
            operador: '>',
            valor_corte: '20',
            nulo_cumple: false,
          }),
        ],
      }),
    );
    expect(sql).toContain('WHERE\n  -- r_x v1');
    expect(sql).toContain(
      '    (CMF.CMF_SDO_CAS_DIR IS NULL OR CMF.CMF_SDO_CAS_DIR <= 0)\n    AND (CMF.CMF_SDO_CAS_DIR_1 IS NULL',
    );
    expect(sql).toContain('  -- r_y v1');
    expect(sql).toContain('  AND (\n    COMERCIAL.EDAD > 20\n  )');
    expect(sql).toContain('LEFT JOIN `proyecto.dataset.CMF` AS CMF USING (RUT)');
  });

  it('reglas solo para prospectos dejan pasar a los clientes', () => {
    const { sql } = generarWhere(entrada({ reglas: [regla({ aplica_a: 'PROSPECTO' })] }));
    expect(sql).toContain("IFNULL(ESTRATEGIA.FECHA_MIN_CTA, '') <> ''\n    OR (");
  });

  it('renta del prospecto usa los parámetros; sin monto avisa y no la aplica', () => {
    const renta = regla({
      regla_id: 'r_renta_min',
      tipo_regla: 'RENTA_PROSPECTO',
      aplica_a: 'PROSPECTO',
      condicion_id: null,
      nombre_tabla: null,
      nombre_columna: null,
      operador: null,
    });
    const con = generarWhere(
      entrada({
        reglas: [renta],
        parametros: { MONTO_EXCLUSION_PROSPECTO: '2200000', DIAS_VIGENCIA_RENTA_INGRESADA: '62' },
      }),
    );
    expect(con.sql).toContain("INTERVAL 62 DAY) < DATE '2026-11-26'");
    expect(con.sql).toContain('COMERCIAL.PAU_REN_LIQ_UF * COMERCIAL.PAU_VAL_UF >= 2200000');
    const sin = generarWhere(entrada({ reglas: [renta] }));
    expect(sin.avisos[0]).toContain('MONTO_EXCLUSION_PROSPECTO');
    expect(sin.sql).toContain('TRUE  -- no hay reglas activas');
  });

  it('regla activa sin condiciones: comentario y aviso', () => {
    const { sql, avisos } = generarWhere(
      entrada({
        reglas: [
          regla({
            condicion_id: null,
            nombre_tabla: null,
            nombre_columna: null,
            operador: null,
            descripcion: 'Falta TC_HABILITADA',
          }),
        ],
      }),
    );
    expect(sql).toContain('-- r_x · Regla: no se aplica. Falta TC_HABILITADA');
    expect(avisos).toHaveLength(1);
  });

  it('excepciones vigentes: NUNCA fuera, SIEMPRE dentro; las vencidas no cuentan', () => {
    const { sql } = generarWhere(
      entrada({
        reglas: [regla({})],
        excepciones: [
          { rut: 11, decision: 'NUNCA', vigente_hasta: null },
          { rut: 22, decision: 'SIEMPRE', vigente_hasta: '2026-12-31' },
          { rut: 33, decision: 'SIEMPRE', vigente_hasta: '2026-01-01' },
        ],
      }),
    );
    expect(sql).toContain('ESTRATEGIA.RUT NOT IN (\n    11\n  )\n  AND (');
    expect(sql).toContain('ESTRATEGIA.RUT IN (\n      22\n    )\n    OR (');
    expect(sql).not.toContain('33');
  });

  it('novedades con envío NORMAL; con MASIVO no se agregan', () => {
    const novedades = [
      {
        nombre_tabla: 'BANCO',
        nombre_columna: 'BCO_DEU_CON_CUO',
        tipo_dato: 'NUMERIC',
        tipo_novedad: 'RANGO',
        monto_minimo: '500000',
        meses_minimos: 1,
      },
      {
        nombre_tabla: 'CMF',
        nombre_columna: 'CMF_DEU_COM_1',
        tipo_dato: 'NUMERIC',
        tipo_novedad: 'LITERAL',
        monto_minimo: null,
        meses_minimos: null,
      },
    ];
    const normal = generarWhere(entrada({ novedades, incluirNovedades: true }));
    expect(normal.sql).toContain(
      'ABS(IFNULL(BANCO.BCO_DEU_CON_CUO, 0) - IFNULL(ANT_BANCO.BCO_DEU_CON_CUO, 0)) >= 500000',
    );
    expect(normal.sql).toContain('OR CMF.CMF_DEU_COM_1 IS DISTINCT FROM ANT_CMF.CMF_DEU_COM_1');
    expect(normal.sql).toContain('AS ANT_BANCO USING (RUT)');
    const masivo = generarWhere(
      entrada({
        novedades,
        incluirNovedades: true,
        control: {
          fecha_desde: '2026-11-20',
          solicitar_pausa: true,
          tipo_envio: 'MASIVO',
          motivo_operacion: 'Campaña',
        },
      }),
    );
    expect(masivo.sql).not.toContain('ANT_BANCO');
    expect(masivo.sql).toContain('no aplican (envío MASIVO)');
    expect(masivo.sql).toContain('ATENCIÓN: el envío está en pausa');
  });
});

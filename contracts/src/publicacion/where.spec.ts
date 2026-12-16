import { describe, expect, it } from 'vitest';
import { generarWhere, literal, type EntradaWhere, type FilaReglaVigente } from './where.js';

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

/** Evaluador mínimo de lógica de tres valores (null = desconocido) para comprobar la equivalencia. */
type V = number | null;
const cmp: Record<string, (a: number, b: number) => boolean> = {
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
  '<>': (a, b) => a !== b,
  '>': (a, b) => a > b,
  '<': (a, b) => a < b,
  '=': (a, b) => a === b,
};
const INV: Record<string, string> = { '<=': '>', '>=': '<', '<>': '=' };

describe('equivalencia con la permanencia', () => {
  const cortes: V[] = [null, 4, 5, 6];
  for (const op of ['<=', '>=', '<>']) {
    for (const nuloCumple of [true, false]) {
      it(`${op} con nulo_cumple=${nuloCumple}: deja pasar los mismos valores`, () => {
        for (const v of cortes) {
          // Permanencia anterior: (col IS NULL OR col op 5) con nulo_cumple; col op 5 sin él (NULL no pasa).
          const permanece = v === null ? nuloCumple : cmp[op]!(v, 5);
          // Nueva: NOT COALESCE((col IS NULL OR)? col opInv 5, FALSE).
          const excl: boolean | null = v === null ? (nuloCumple ? null : true) : cmp[INV[op]!]!(v, 5);
          const pasa = !(excl ?? false);
          expect(pasa).toBe(permanece);
        }
      });
    }
  }

  it('la expresión generada usa el operador contrario y NOT COALESCE', () => {
    for (const op of ['<=', '>=', '<>']) {
      const { sql } = generarWhere(entrada({ reglas: [regla({ operador: op, valor_corte: '5' })] }));
      expect(sql).toContain(`CMF.CMF_SDO_CAS_DIR ${INV[op]!} 5,`);
    }
  });
});

describe('generarWhere', () => {
  it('ventana con varias columnas: operador > unido con OR dentro de NOT COALESCE', () => {
    const v = (condicion_id: number, nombre_columna: string, nombre_tabla = 'CMF') =>
      regla({
        regla_id: 'r_cast_dir_cmf',
        version: 10,
        nombre: 'Castigo Directo 60M',
        condicion_id,
        nombre_tabla,
        nombre_columna,
        valor_corte: '650000',
      });
    const { sql, avisos } = generarWhere(
      entrada({
        reglas: [v(1, 'CMF_SDO_CAS_DIR_1'), v(2, 'CAST_CMF_2_6', 'ESTRATEGIA'), v(3, 'CAST_CMF_49_60', 'ESTRATEGIA')],
      }),
    );
    expect(avisos).toEqual([]);
    expect(sql).toContain(
      [
        '  -- r_cast_dir_cmf v10 · Castigo Directo 60M · aplica a AMBOS · motivo: Motivo',
        '  -- Excluye si se cumple alguna condición; sin dato no excluye',
        '  (',
        '    NOT COALESCE(',
        '      CMF.CMF_SDO_CAS_DIR_1 > 650000',
        '      OR ESTRATEGIA.CAST_CMF_2_6 > 650000',
        '      OR ESTRATEGIA.CAST_CMF_49_60 > 650000,',
        '      FALSE',
        '    )',
        '  )',
      ].join('\n'),
    );
    expect(sql).not.toContain('IS NULL');
  });

  it('regla con una sola columna: misma envoltura y comentario en singular', () => {
    const { sql } = generarWhere(entrada({ reglas: [regla({ operador: '<=', valor_corte: '0' })] }));
    expect(sql).toContain(
      [
        '  -- Excluye si se cumple la condición; sin dato no excluye',
        '  (',
        '    NOT COALESCE(',
        '      CMF.CMF_SDO_CAS_DIR > 0,',
        '      FALSE',
        '    )',
        '  )',
      ].join('\n'),
    );
  });

  it('marca <> 1 se excluye con = 1', () => {
    const { sql } = generarWhere(
      entrada({
        reglas: [regla({ nombre_tabla: 'ESTRATEGIA', nombre_columna: 'MARCA', operador: '<>', valor_corte: '1' })],
      }),
    );
    expect(sql).toContain('      ESTRATEGIA.MARCA = 1,\n      FALSE');
  });

  it('renta >= se excluye con < y aplica a PROSPECTO', () => {
    const { sql } = generarWhere(
      entrada({
        reglas: [regla({ aplica_a: 'PROSPECTO', nombre_columna: 'RENTA', operador: '>=', valor_corte: '2100000' })],
      }),
    );
    expect(sql).toContain(
      [
        "IFNULL(ESTRATEGIA.FECHA_MIN_CTA, '') <> ''",
        '    OR (',
        '      NOT COALESCE(',
        '        CMF.RENTA < 2100000,',
        '        FALSE',
        '      )',
        '    )',
      ].join('\n'),
    );
  });

  it('nulo_cumple=false: un NULL excluye', () => {
    const { sql } = generarWhere(
      entrada({ reglas: [regla({ nulo_cumple: false, operador: '>', valor_corte: '20' })] }),
    );
    expect(sql).toContain('(CMF.CMF_SDO_CAS_DIR IS NULL OR CMF.CMF_SDO_CAS_DIR <= 20),');
  });

  it('BETWEEN e IN salen como NOT (...)', () => {
    const { sql } = generarWhere(
      entrada({
        reglas: [
          regla({ regla_id: 'r_b', operador: 'BETWEEN', valor_corte: '18', valor_corte_hasta: '75' }),
          regla({ regla_id: 'r_i', operador: 'IN', valor_corte: '1, 2' }),
        ],
      }),
    );
    expect(sql).toContain('NOT (CMF.CMF_SDO_CAS_DIR BETWEEN 18 AND 75),');
    expect(sql).toContain('NOT (CMF.CMF_SDO_CAS_DIR IN (1, 2)),');
  });

  it('IS_NULL e IS_NOT_NULL salen como NOT (...) y operador desconocido falla', () => {
    const { sql } = generarWhere(
      entrada({
        reglas: [
          regla({ regla_id: 'r_n', operador: 'IS_NULL', valor_corte: null }),
          regla({ regla_id: 'r_nn', operador: 'IS_NOT_NULL', valor_corte: null, nulo_cumple: false }),
        ],
      }),
    );
    expect(sql).toContain('NOT (CMF.CMF_SDO_CAS_DIR IS NULL),');
    expect(sql).toContain('NOT (CMF.CMF_SDO_CAS_DIR IS NOT NULL),');
    expect(() => generarWhere(entrada({ reglas: [regla({ operador: 'LIKE', valor_corte: 'x' })] }))).toThrow();
  });

  it('une las condiciones de una regla con OR y las reglas con AND', () => {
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
    expect(sql).toContain('      CMF.CMF_SDO_CAS_DIR > 0\n      OR CMF.CMF_SDO_CAS_DIR_1 > 0,');
    expect(sql).toContain('  -- r_y v1');
    expect(sql).toContain('  AND (\n    NOT COALESCE(');
  });

  it('reglas solo para prospectos dejan pasar a los clientes', () => {
    const { sql } = generarWhere(entrada({ reglas: [regla({ aplica_a: 'PROSPECTO' })] }));
    expect(sql).toContain("IFNULL(ESTRATEGIA.FECHA_MIN_CTA, '') <> ''\n    OR (");
  });

  it('CMF_SEMANAL con 2 columnas: (a OR b) AND fecha reciente dentro de NOT COALESCE', () => {
    const semanal = (condicion_id: number, nombre_columna: string) =>
      regla({ regla_id: 'r_sem', tipo_regla: 'CMF_SEMANAL', condicion_id, nombre_columna });
    const { sql, avisos } = generarWhere(
      entrada({ reglas: [semanal(1, 'CMF_DEU_DIR_VEN_180_3ANOS'), semanal(2, 'CMF_DEU_DIR_VEN')] }),
    );
    expect(avisos).toEqual([]);
    expect(sql).toContain(
      [
        '  -- r_sem v1 · Regla · aplica a AMBOS · motivo: Motivo',
        '  -- Excluye si se cumple alguna condición; sin dato no excluye',
        '  -- CMF_SEMANAL: solo se evalúa si el corte semanal es más nuevo que el mensual',
        '  (',
        '    NOT COALESCE(',
        '      (',
        '        CMF.CMF_DEU_DIR_VEN_180_3ANOS > 0',
        '        OR CMF.CMF_DEU_DIR_VEN > 0',
        '      )',
        '      AND SAFE_CAST(CMF.CMF_FECHA_PROCESO AS DATE) > DATE_ADD(SAFE_CAST(CMF.CMF_FECHA_PROCESO_1 AS DATE), INTERVAL 1 MONTH),',
        '      FALSE',
        '    )',
        '  )',
      ].join('\n'),
    );
  });

  it('CMF_SEMANAL con 1 columna: sin paréntesis internos', () => {
    const { sql } = generarWhere(
      entrada({ reglas: [regla({ regla_id: 'r_sem', tipo_regla: 'CMF_SEMANAL', nombre_columna: 'CMF_DEU_DIR_VEN' })] }),
    );
    expect(sql).toContain(
      [
        '    NOT COALESCE(',
        '      CMF.CMF_DEU_DIR_VEN > 0',
        '      AND SAFE_CAST(CMF.CMF_FECHA_PROCESO AS DATE) > DATE_ADD(SAFE_CAST(CMF.CMF_FECHA_PROCESO_1 AS DATE), INTERVAL 1 MONTH),',
        '      FALSE',
        '    )',
      ].join('\n'),
    );
  });

  it('CMF_SEMANAL sin condiciones no se aplica; una regla común no lleva la fecha', () => {
    const vacia = regla({
      tipo_regla: 'CMF_SEMANAL',
      condicion_id: null,
      nombre_tabla: null,
      nombre_columna: null,
      operador: null,
    });
    const sin = generarWhere(entrada({ reglas: [vacia] }));
    expect(sin.sql).not.toContain('CMF_FECHA_PROCESO');
    expect(sin.avisos[0]).toContain('sin condiciones');
    expect(generarWhere(entrada({ reglas: [regla({})] })).sql).not.toContain('CMF_FECHA_PROCESO');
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

  describe('excepcionesConFecha (texto que se guarda)', () => {
    const conFecha = (excepciones: EntradaWhere['excepciones']) =>
      generarWhere(entrada({ reglas: [regla({})], excepciones, excepcionesConFecha: true })).sql;

    it('sin vencimiento quedan como siempre', () => {
      const sql = conFecha([
        { rut: 11, decision: 'NUNCA', vigente_hasta: null },
        { rut: 22, decision: 'SIEMPRE', vigente_hasta: null },
      ]);
      expect(sql).toContain('ESTRATEGIA.RUT NOT IN (\n    11\n  )\n  AND (');
      expect(sql).toContain('ESTRATEGIA.RUT IN (\n      22\n    )\n    OR (');
      expect(sql).not.toContain('CURRENT_DATE');
    });

    it('NUNCA con vencimiento: NOT (RUT IN (...) AND hoy <= fecha), agrupadas por fecha', () => {
      const sql = conFecha([
        { rut: 11, decision: 'NUNCA', vigente_hasta: null },
        { rut: 44, decision: 'NUNCA', vigente_hasta: '2026-12-20' },
        { rut: 33, decision: 'NUNCA', vigente_hasta: '2026-12-20' },
        { rut: 55, decision: 'NUNCA', vigente_hasta: '2026-12-31' },
      ]);
      expect(sql).toContain('-- Excepciones NUNCA (4): no se envían · las que tienen fecha valen hasta ese día');
      expect(sql).toContain('ESTRATEGIA.RUT NOT IN (\n    11\n  )');
      expect(sql).toContain(
        "AND NOT (\n    ESTRATEGIA.RUT IN (\n      33, 44\n    )\n    AND CURRENT_DATE('America/Santiago') <= DATE '2026-12-20'\n  )",
      );
      expect(sql).toContain("AND CURRENT_DATE('America/Santiago') <= DATE '2026-12-31'");
      expect(sql.indexOf("DATE '2026-12-20'")).toBeLessThan(sql.indexOf("DATE '2026-12-31'"));
    });

    it('NUNCA solo con fecha: no queda un NOT IN suelto ni un AND al comienzo', () => {
      const sql = conFecha([{ rut: 44, decision: 'NUNCA', vigente_hasta: '2026-12-20' }]);
      expect(sql).not.toContain('NOT IN');
      expect(sql).toContain('WHERE\n  -- Excepciones NUNCA (1)');
      expect(sql).toMatch(/\n {2}NOT \(\n {4}ESTRATEGIA\.RUT IN \(\n {6}44\n {4}\)\n {4}AND CURRENT_DATE/);
    });

    it('SIEMPRE con vencimiento: (RUT IN (...) AND hoy <= fecha) OR resto', () => {
      const sql = conFecha([
        { rut: 22, decision: 'SIEMPRE', vigente_hasta: null },
        { rut: 77, decision: 'SIEMPRE', vigente_hasta: '2026-12-20' },
      ]);
      expect(sql).toContain('ESTRATEGIA.RUT IN (\n    22\n  )');
      expect(sql).toContain(
        "OR (\n    ESTRATEGIA.RUT IN (\n      77\n    )\n    AND CURRENT_DATE('America/Santiago') <= DATE '2026-12-20'\n  )",
      );
      expect(sql.trimEnd().endsWith(')')).toBe(true);
    });

    it('las vencidas a la fecha se omiten; la del mismo día se mantiene', () => {
      const sql = conFecha([
        { rut: 33, decision: 'NUNCA', vigente_hasta: '2026-11-25' },
        { rut: 44, decision: 'NUNCA', vigente_hasta: '2026-11-26' },
        { rut: 55, decision: 'SIEMPRE', vigente_hasta: '2026-01-01' },
      ]);
      expect(sql).not.toMatch(/\b33\b/);
      expect(sql).not.toMatch(/\b55\b/);
      expect(sql).toContain("DATE '2026-11-26'");
      expect(sql).not.toContain('SIEMPRE');
    });

    it('el encabezado dice que es la última configuración guardada y cuándo se generó', () => {
      const sql = conFecha([]);
      expect(sql.split('\n')[0]).toBe(
        '-- Filtro de los tablones: última configuración guardada en mantenedor_propuesta, generado el 2026-11-26.',
      );
    });

    it('sin la opción el resultado no cambia (encabezado y listas planas)', () => {
      const excepciones = [
        { rut: 11, decision: 'NUNCA', vigente_hasta: '2026-12-20' },
        { rut: 22, decision: 'SIEMPRE', vigente_hasta: null },
      ];
      const { sql } = generarWhere(entrada({ reglas: [regla({})], excepciones }));
      expect(sql.split('\n')[0]).toBe(
        '-- Filtro de los tablones generado desde mantenedor_propuesta para el proceso del 2026-11-26.',
      );
      expect(sql).toContain('ESTRATEGIA.RUT NOT IN (\n    11\n  )\n  AND (');
      expect(sql).not.toContain('CURRENT_DATE');
    });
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

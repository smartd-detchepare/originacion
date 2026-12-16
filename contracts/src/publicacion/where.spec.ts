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
          // Nueva: NOT COALESCE((col IS NULL OR)? col opInv 5, FALSE) (y dentro de NOT ( ... OR ... ) es lo mismo).
          const excl: boolean | null = v === null ? (nuloCumple ? null : true) : cmp[INV[op]!]!(v, 5);
          const pasa = !(excl ?? false);
          expect(pasa).toBe(permanece);
        }
      });
    }
  }

  it('la expresión generada usa el operador contrario dentro de COALESCE', () => {
    for (const op of ['<=', '>=', '<>']) {
      const { sql } = generarWhere(entrada({ reglas: [regla({ operador: op, valor_corte: '5' })] }));
      expect(sql).toContain(`CMF.CMF_SDO_CAS_DIR ${INV[op]!} 5,`);
    }
  });
});

/** Evaluador del texto generado (lógica de tres valores) para comparar la forma con un solo NOT contra la anterior. */
type T3 = boolean | null;
interface Fila {
  cliente: boolean;
  reciente: T3;
  cols: Record<string, V>;
}
const y3 = (a: T3, b: T3): T3 => (a === false || b === false ? false : a === null || b === null ? null : true);
const o3 = (a: T3, b: T3): T3 => (a === true || b === true ? true : a === null || b === null ? null : false);
const n3 = (a: T3): T3 => (a === null ? null : !a);

function evaluarSql(texto: string, fila: Fila): T3 {
  const src = texto
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  let i = 0;
  const salta = (): void => {
    while (src[i] === ' ') i++;
  };
  const empieza = (p: string): boolean => {
    salta();
    return src.startsWith(p, i);
  };
  const atomo = (): T3 => {
    salta();
    const ini = i;
    let prof = 0;
    while (i < src.length) {
      if (prof === 0 && (src[i] === ',' || src[i] === ')' || src.startsWith(' AND ', i) || src.startsWith(' OR ', i)))
        break;
      if (src[i] === '(') prof++;
      if (src[i] === ')') prof--;
      i++;
    }
    const t = src.slice(ini, i).trim();
    if (t === "IFNULL(ESTRATEGIA.FECHA_MIN_CTA, '') <> ''") return fila.cliente;
    if (t.startsWith('SAFE_CAST(CMF.CMF_FECHA_PROCESO AS DATE)')) return fila.reciente;
    const m = /^(\w+\.\w+) (>|<|=|<=|>=|<>) (-?\d+)$/.exec(t);
    if (!m) throw new Error(`átomo no soportado: ${t}`);
    const v = fila.cols[m[1]!];
    if (v === undefined) throw new Error(`columna desconocida: ${m[1]!}`);
    return v === null ? null : cmp[m[2]!]!(v, Number(m[3]));
  };
  const primario = (): T3 => {
    if (empieza('NOT ')) {
      i += 4;
      return n3(primario());
    }
    if (empieza('COALESCE(')) {
      salta();
      i += 'COALESCE('.length;
      const a = expr();
      salta();
      i++; // ,
      const b = expr();
      salta();
      i++; // )
      return a ?? b;
    }
    if (empieza('(')) {
      salta();
      i++;
      const r = expr();
      salta();
      i++;
      return r;
    }
    if (empieza('TRUE')) {
      i += 4;
      return true;
    }
    if (empieza('FALSE')) {
      i += 5;
      return false;
    }
    return atomo();
  };
  const conjuncion = (): T3 => {
    let r = primario();
    while (empieza('AND ')) {
      i += 4;
      r = y3(r, primario());
    }
    return r;
  };
  const expr = (): T3 => {
    let r = conjuncion();
    while (empieza('OR ')) {
      i += 3;
      r = o3(r, conjuncion());
    }
    return r;
  };
  const r = expr();
  salta();
  if (i < src.length) throw new Error(`sobra texto: ${src.slice(i)}`);
  return r;
}

interface Esp {
  id: string;
  aplica: string;
  cols: string[]; // 'TABLA.COL'
  semanal?: boolean;
}

/** Forma anterior: cada regla `grupo OR NOT COALESCE(exclusión, FALSE)` y las reglas unidas con AND. */
function pasaAnterior(reglas: Esp[], f: Fila): boolean {
  let todo: T3 = true;
  for (const r of reglas) {
    let excl: T3 = false;
    for (const c of r.cols) {
      const v = f.cols[c]!;
      excl = o3(excl, v === null ? null : v > 5);
    }
    if (r.semanal) excl = y3(excl, f.reciente);
    const noCoalesce = !(excl ?? false);
    const exento = r.aplica === 'PROSPECTO' ? f.cliente : r.aplica === 'CLIENTE' ? !f.cliente : false;
    todo = y3(todo, exento || noCoalesce);
  }
  return todo === true;
}

describe('equivalencia de la forma NOT ( regla OR regla ) con la anterior', () => {
  const filas: Fila[] = [];
  for (const cliente of [true, false])
    for (const reciente of [true, false, null] as T3[])
      for (const a of [null, 4, 5, 6] as V[])
        for (const b of [null, 4, 6] as V[])
          for (const c of [null, 4, 6] as V[])
            filas.push({ cliente, reciente, cols: { 'CMF.A': a, 'ESTRATEGIA.B': b, 'COMERCIAL.C': c } });

  const filaSql = (e: Esp) =>
    e.cols.map((col, k) => {
      const [t, n] = col.split('.');
      return regla({
        regla_id: e.id,
        aplica_a: e.aplica,
        tipo_regla: e.semanal ? 'CMF_SEMANAL' : 'CONDICIONES',
        condicion_id: k + 1,
        nombre_tabla: t!,
        nombre_columna: n!,
        operador: '<=',
        valor_corte: '5',
      });
    });

  const casos: Esp[][] = [
    [
      { id: 'r_p', aplica: 'PROSPECTO', cols: ['CMF.A'] },
      { id: 'r_a', aplica: 'AMBOS', cols: ['ESTRATEGIA.B', 'COMERCIAL.C'] },
    ],
    [
      { id: 'r_c', aplica: 'CLIENTE', cols: ['CMF.A', 'ESTRATEGIA.B'], semanal: true },
      { id: 'r_a', aplica: 'AMBOS', cols: ['COMERCIAL.C'] },
    ],
    [
      { id: 'r_s', aplica: 'AMBOS', cols: ['CMF.A'], semanal: true },
      { id: 'r_p', aplica: 'PROSPECTO', cols: ['ESTRATEGIA.B', 'COMERCIAL.C'] },
      { id: 'r_c', aplica: 'CLIENTE', cols: ['COMERCIAL.C'] },
    ],
    [
      { id: 'r_a', aplica: 'AMBOS', cols: ['CMF.A'] },
      { id: 'r_s', aplica: 'PROSPECTO', cols: ['ESTRATEGIA.B', 'CMF.A'], semanal: true },
      { id: 'r_b', aplica: 'AMBOS', cols: ['COMERCIAL.C'] },
    ],
  ];

  casos.forEach((reglas, n) => {
    it(`caso ${n + 1} (${reglas.length} reglas): pasa exactamente el mismo conjunto de RUT`, () => {
      const { sql } = generarWhere(entrada({ reglas: reglas.flatMap(filaSql) }));
      const cuerpo = sql.slice(sql.indexOf('WHERE\n') + 6);
      let pasan = 0;
      for (const f of filas) {
        const nueva = evaluarSql(cuerpo, f) === true;
        expect(nueva).toBe(pasaAnterior(reglas, f));
        if (nueva) pasan++;
      }
      expect(pasan).toBeGreaterThan(0);
      expect(pasan).toBeLessThan(filas.length);
    });
  });
});

describe('generarWhere', () => {
  it('ventana con varias columnas: operador > unido con OR dentro de COALESCE', () => {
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
        '    -- r_cast_dir_cmf v10 · Castigo Directo 60M · aplica a AMBOS · motivo: Motivo',
        '    -- Excluye si se cumple alguna condición; sin dato no excluye',
        '    COALESCE(',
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
        '    -- Excluye si se cumple la condición; sin dato no excluye',
        '    COALESCE(',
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
        '    COALESCE(',
        "      NOT (IFNULL(ESTRATEGIA.FECHA_MIN_CTA, '') <> '')",
        '      AND CMF.RENTA < 2100000,',
        '      FALSE',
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

  it('une las condiciones de una regla con OR y las reglas con OR dentro de un solo NOT', () => {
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
    expect(sql).toContain(
      'WHERE\n  -- Restricciones: se excluye el RUT si cumple alguna regla (unidas con OR); sin dato no excluye\n  NOT (\n    -- r_x v1',
    );
    expect(sql).toContain('      CMF.CMF_SDO_CAS_DIR > 0\n      OR CMF.CMF_SDO_CAS_DIR_1 > 0,');
    expect(sql).toContain('    -- r_y v1');
    expect(sql).toContain('    OR COALESCE(');
    expect(sql).not.toContain('NOT COALESCE');
    expect(sql.match(/\bNOT \(\n/g)).toHaveLength(1);
    expect(sql.trimEnd().endsWith('\n  )')).toBe(true);
  });

  it('reglas solo para prospectos no excluyen a los clientes; las de clientes, a los prospectos', () => {
    const { sql } = generarWhere(entrada({ reglas: [regla({ aplica_a: 'PROSPECTO' })] }));
    expect(sql).toContain(
      "COALESCE(\n      NOT (IFNULL(ESTRATEGIA.FECHA_MIN_CTA, '') <> '')\n      AND CMF.CMF_SDO_CAS_DIR > 0,",
    );
  });

  it('CMF_SEMANAL con 2 columnas: (a OR b) AND fecha reciente dentro de COALESCE', () => {
    const semanal = (condicion_id: number, nombre_columna: string) =>
      regla({ regla_id: 'r_sem', tipo_regla: 'CMF_SEMANAL', condicion_id, nombre_columna });
    const { sql, avisos } = generarWhere(
      entrada({ reglas: [semanal(1, 'CMF_DEU_DIR_VEN_180_3ANOS'), semanal(2, 'CMF_DEU_DIR_VEN')] }),
    );
    expect(avisos).toEqual([]);
    expect(sql).toContain(
      [
        '    -- r_sem v1 · Regla · aplica a AMBOS · motivo: Motivo',
        '    -- Excluye si se cumple alguna condición; sin dato no excluye',
        '    -- CMF_SEMANAL: solo se evalúa si el corte semanal es más nuevo que el mensual',
        '    COALESCE(',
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
        '    COALESCE(',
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

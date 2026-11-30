/**
 * Arma el WHERE (SQL de BigQuery) que filtra los tablones con la configuración publicada en `mantenedor_propuesta`.
 * Es una ayuda para ingeniería de datos: el mantenedor no lo ejecuta. Función pura; la lectura de Spanner está en
 * `where-tablones.ts`.
 *
 * Supuestos (los mismos del AS-IS «Reglas de exclusiones»):
 * - Los tablones se unen por RUT partiendo de ESTRATEGIA y cada uno usa su nombre como alias.
 * - Cliente = ESTRATEGIA.FECHA_MIN_CTA con valor; prospecto = vacío o NULL.
 * - Cada condición es lo que el RUT debe cumplir para SEGUIR; las reglas se unen con AND.
 */

export interface FilaReglaVigente {
  regla_id: string;
  version: number;
  nombre: string;
  descripcion: string | null;
  tipo_regla: string;
  aplica_a: string;
  motivo_exclusion: string;
  efecto_oferta: string;
  condicion_id: number | null;
  nombre_tabla: string | null;
  nombre_columna: string | null;
  tipo_dato: string | null;
  operador: string | null;
  valor_corte: string | null;
  valor_corte_hasta: string | null;
  nulo_cumple: boolean | null;
}

export interface FilaNovedad {
  nombre_tabla: string;
  nombre_columna: string;
  tipo_dato: string | null;
  tipo_novedad: string;
  monto_minimo: string | null;
  meses_minimos: number | null;
}

export interface FilaExcepcion {
  rut: number;
  decision: string;
  vigente_hasta: string | null;
}

export interface FilaControl {
  fecha_desde: string;
  solicitar_pausa: boolean;
  tipo_envio: string;
  motivo_operacion: string | null;
}

export interface EntradaWhere {
  fecha: string; // 'AAAA-MM-DD': fecha del proceso
  reglas: FilaReglaVigente[];
  novedades: FilaNovedad[];
  excepciones: FilaExcepcion[];
  parametros: Record<string, string>;
  control: FilaControl | null;
  incluirNovedades: boolean;
}

export interface ResultadoWhere {
  sql: string;
  avisos: string[];
}

export const TABLA_BASE = 'ESTRATEGIA';
export const ES_CLIENTE = `IFNULL(${TABLA_BASE}.FECHA_MIN_CTA, '') <> ''`;
const NUMERICOS = new Set(['NUMERIC', 'INT64', 'FLOAT64', 'BIGNUMERIC']);
const COMPARADORES = new Set(['=', '<>', '>', '>=', '<', '<=']);

/** Texto de un comentario SQL en una sola línea. */
function comentario(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim();
}

/** Valor de corte como literal de BigQuery según el tipo de la columna. */
export function literal(valor: string, tipo: string | null): string {
  if (tipo && NUMERICOS.has(tipo)) {
    if (!/^-?\d+(\.\d+)?$/.test(valor.trim())) throw new Error(`Valor «${valor}» no es numérico para ${tipo}`);
    return valor.trim();
  }
  const escapado = `'${valor.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  if (tipo === 'DATETIME') return `DATETIME ${escapado}`;
  if (tipo === 'DATE') return `DATE ${escapado}`;
  return escapado;
}

/** Una condición de permanencia como expresión SQL. */
export function condicionSql(c: {
  nombre_tabla: string;
  nombre_columna: string;
  tipo_dato: string | null;
  operador: string;
  valor_corte: string | null;
  valor_corte_hasta: string | null;
  nulo_cumple: boolean;
}): string {
  const col = `${c.nombre_tabla}.${c.nombre_columna}`;
  const valor = (): string => {
    if (c.valor_corte === null) throw new Error(`${col}: falta valor_corte para «${c.operador}»`);
    return literal(c.valor_corte, c.tipo_dato);
  };
  let expr: string;
  if (c.operador === 'IS_NULL') return `${col} IS NULL`;
  if (c.operador === 'IS_NOT_NULL') return `${col} IS NOT NULL`;
  if (COMPARADORES.has(c.operador)) expr = `${col} ${c.operador} ${valor()}`;
  else if (c.operador === 'BETWEEN') {
    if (c.valor_corte_hasta === null) throw new Error(`${col}: BETWEEN sin valor_corte_hasta`);
    expr = `${col} BETWEEN ${valor()} AND ${literal(c.valor_corte_hasta, c.tipo_dato)}`;
  } else if (c.operador === 'IN') {
    const lista = (c.valor_corte ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0)
      .map((v) => literal(v, c.tipo_dato));
    if (lista.length === 0) throw new Error(`${col}: IN sin valores`);
    expr = `${col} IN (${lista.join(', ')})`;
  } else throw new Error(`${col}: operador desconocido «${c.operador}»`);
  return c.nulo_cumple ? `(${col} IS NULL OR ${expr})` : expr;
}

/** Plantilla de la regla de renta del prospecto (AS-IS «Regla inicial»). */
function rentaProspecto(parametros: Record<string, string>, fecha: string): string[] | null {
  const monto = parametros['MONTO_EXCLUSION_PROSPECTO'];
  if (!monto) return null;
  const m = literal(monto, 'NUMERIC');
  const dias = parametros['DIAS_VIGENCIA_RENTA_INGRESADA'];
  if (!dias) return [`IFNULL(COMERCIAL.RENTA_FINAL >= ${m}, FALSE)`];
  const fechaIng = `SAFE.PARSE_DATE('%Y%m%d', COMERCIAL.PAU_FEC_ING)`; // formato supuesto: '19800101'
  return [
    'IFNULL(',
    '  CASE',
    `    WHEN ${fechaIng} IS NULL OR COMERCIAL.PAU_FEC_ING = '19800101'`,
    `      OR DATE_ADD(${fechaIng}, INTERVAL ${literal(dias, 'INT64')} DAY) < DATE '${fecha}'`,
    `      THEN COMERCIAL.RENTA_FINAL >= ${m}`,
    `    ELSE COMERCIAL.PAU_REN_LIQ_UF * COMERCIAL.PAU_VAL_UF >= ${m}`,
    '  END,',
    'FALSE)',
  ];
}

function sangrar(lineas: string[], n: number): string[] {
  const pad = ' '.repeat(n);
  return lineas.map((l) => (l.length > 0 ? pad + l : l));
}

/** Une bloques (cada uno de varias líneas) poniendo el conector en su primera línea que no es comentario. */
function unir(bloques: string[][], conector: 'AND' | 'OR'): string[] {
  const salida: string[] = [];
  bloques.forEach((b, i) => {
    if (i === 0) {
      salida.push(...b);
      return;
    }
    const k = b.findIndex((l) => !l.startsWith('--'));
    salida.push(...b.map((l, j) => (j === k ? `${conector} ${l}` : l)));
  });
  return salida;
}

function listaRut(ruts: number[]): string[] {
  const filas: string[] = [];
  for (let i = 0; i < ruts.length; i += 10) filas.push(ruts.slice(i, i + 10).join(', '));
  return filas.map((f, i) => (i < filas.length - 1 ? `${f},` : f));
}

export function generarWhere(e: EntradaWhere): ResultadoWhere {
  const avisos: string[] = [];
  const tablas = new Set<string>([TABLA_BASE]);

  // Agrupar filas de la vista por regla.
  const porRegla = new Map<string, FilaReglaVigente[]>();
  for (const f of e.reglas) {
    const lista = porRegla.get(f.regla_id) ?? [];
    lista.push(f);
    porRegla.set(f.regla_id, lista);
  }

  const bloquesReglas: string[][] = [];
  const omitidas: string[] = [];
  for (const [id, filas] of porRegla) {
    const r = filas[0]!;
    const cabecera = comentario(
      `-- ${id} v${r.version} · ${r.nombre} · aplica a ${r.aplica_a} · motivo: ${r.motivo_exclusion}` +
        (r.efecto_oferta === 'MANTENER' ? ' · la oferta vigente se mantiene' : ''),
    );
    let cuerpo: string[] | null;
    if (r.tipo_regla === 'RENTA_PROSPECTO') {
      cuerpo = rentaProspecto(e.parametros, e.fecha);
      tablas.add('COMERCIAL');
      if (!cuerpo) avisos.push(`${id}: falta el parámetro MONTO_EXCLUSION_PROSPECTO; la regla no se aplica.`);
    } else {
      const conds = filas
        .filter((f) => f.condicion_id !== null && f.nombre_tabla && f.nombre_columna && f.operador)
        .sort((a, b) => (a.condicion_id ?? 0) - (b.condicion_id ?? 0));
      const sql: string[] = [];
      for (const c of conds) {
        if (c.tipo_dato === null) avisos.push(`${id}: ${c.nombre_tabla}.${c.nombre_columna} no está en la metadata.`);
        tablas.add(c.nombre_tabla!);
        sql.push(
          condicionSql({
            nombre_tabla: c.nombre_tabla!,
            nombre_columna: c.nombre_columna!,
            tipo_dato: c.tipo_dato,
            operador: c.operador!,
            valor_corte: c.valor_corte,
            valor_corte_hasta: c.valor_corte_hasta,
            nulo_cumple: c.nulo_cumple ?? false,
          }),
        );
      }
      cuerpo =
        sql.length > 0
          ? unir(
              sql.map((s) => [s]),
              'AND',
            )
          : null;
      if (!cuerpo) avisos.push(`${id} (${r.nombre}): activa pero sin condiciones publicadas; no se aplica.`);
    }
    if (!cuerpo) {
      omitidas.push(comentario(`-- ${id} · ${r.nombre}: no se aplica. ${r.descripcion ?? ''}`));
      continue;
    }
    // Reglas que aplican solo a clientes o solo a prospectos: el otro grupo pasa sin evaluarlas.
    const envuelto =
      r.aplica_a === 'CLIENTE'
        ? ['(', `  NOT (${ES_CLIENTE})`, '  OR (', ...sangrar(cuerpo, 4), '  )', ')']
        : r.aplica_a === 'PROSPECTO'
          ? ['(', `  ${ES_CLIENTE}`, '  OR (', ...sangrar(cuerpo, 4), '  )', ')']
          : ['(', ...sangrar(cuerpo, 2), ')'];
    bloquesReglas.push([cabecera, ...envuelto]);
  }

  // Novedades (solo envío NORMAL): el RUT pasa si al menos una columna cambió respecto de la carga anterior.
  const masivo = e.control?.tipo_envio === 'MASIVO';
  let bloqueNovedades: string[] | null = null;
  if (e.incluirNovedades && !masivo) {
    const exprs: string[] = [];
    for (const n of e.novedades) {
      const col = `${n.nombre_tabla}.${n.nombre_columna}`;
      const ant = `ANT_${n.nombre_tabla}.${n.nombre_columna}`;
      tablas.add(n.nombre_tabla);
      if (n.tipo_novedad === 'RANGO' && n.tipo_dato && NUMERICOS.has(n.tipo_dato) && n.monto_minimo !== null) {
        exprs.push(`ABS(IFNULL(${col}, 0) - IFNULL(${ant}, 0)) >= ${literal(n.monto_minimo, 'NUMERIC')}`);
      } else {
        exprs.push(`${col} IS DISTINCT FROM ${ant}`);
      }
    }
    if (exprs.length > 0) {
      bloqueNovedades = [
        `-- Novedades: ${exprs.length} columnas activas. Basta que cambie una.`,
        ...(e.novedades.some((n) => n.meses_minimos !== null)
          ? [
              '-- (meses_minimos de las novedades RANGO no se aplica aquí: falta definir su regla con ingeniería de datos)',
            ]
          : []),
        '(',
        ...sangrar(
          unir(
            exprs.map((x) => [x]),
            'OR',
          ),
          2,
        ),
        ')',
      ];
    }
  }

  // Excepciones vigentes a la fecha.
  const vigentes = e.excepciones.filter((x) => x.vigente_hasta === null || x.vigente_hasta >= e.fecha);
  const nunca = vigentes
    .filter((x) => x.decision === 'NUNCA')
    .map((x) => x.rut)
    .sort((a, b) => a - b);
  const siempre = vigentes
    .filter((x) => x.decision === 'SIEMPRE')
    .map((x) => x.rut)
    .sort((a, b) => a - b);

  // Filtros: reglas (y novedades) unidas con AND.
  const filtros = [...bloquesReglas, ...(bloqueNovedades ? [bloqueNovedades] : [])];
  let cuerpo: string[] = filtros.length > 0 ? unir(filtros, 'AND') : ['TRUE  -- no hay reglas activas'];
  if (siempre.length > 0) {
    cuerpo = [
      `-- Excepciones SIEMPRE (${siempre.length}): se envían aunque no pasen los filtros`,
      `${TABLA_BASE}.RUT IN (`,
      ...sangrar(listaRut(siempre), 2),
      ')',
      'OR (',
      ...sangrar(cuerpo, 2),
      ')',
    ];
  }
  if (nunca.length > 0) {
    cuerpo = [
      `-- Excepciones NUNCA (${nunca.length}): no se envían`,
      `${TABLA_BASE}.RUT NOT IN (`,
      ...sangrar(listaRut(nunca), 2),
      ')',
      'AND (',
      ...sangrar(cuerpo, 2),
      ')',
    ];
  }

  // Encabezado con supuestos y estado del envío.
  const activas = bloquesReglas.length;
  const otras = [...tablas].filter((t) => t !== TABLA_BASE).sort();
  const encabezado = [
    `-- Filtro de los tablones generado desde mantenedor_propuesta para el proceso del ${e.fecha}.`,
    `-- ${activas} reglas aplicadas · ${omitidas.length} activas sin aplicar · ${vigentes.length} excepciones vigentes` +
      (e.incluirNovedades
        ? ` · novedades: ${masivo ? 'no aplican (envío MASIVO)' : `${e.novedades.length} activas`}`
        : ''),
  ];
  if (e.control) {
    encabezado.push(
      comentario(
        `-- Control vigente desde ${e.control.fecha_desde}: envío ${e.control.tipo_envio}, ` +
          `${e.control.solicitar_pausa ? 'EN PAUSA' : 'sin pausa'} (${e.control.motivo_operacion ?? ''})`,
      ),
    );
    if (e.control.solicitar_pausa) {
      encabezado.push('-- ATENCIÓN: el envío está en pausa; este filtro es solo de referencia.');
      avisos.push(`El envío está en pausa desde ${e.control.fecha_desde}.`);
    }
  } else {
    encabezado.push('-- Sin fila de control vigente: se asume envío NORMAL sin pausa.');
  }
  encabezado.push(
    '--',
    '-- Supone los tablones unidos por RUT, cada uno con su nombre como alias:',
    `--   FROM \`proyecto.dataset.${TABLA_BASE}\` AS ${TABLA_BASE}`,
    ...otras.map((t) => `--   LEFT JOIN \`proyecto.dataset.${t}\` AS ${t} USING (RUT)`),
    ...(bloqueNovedades
      ? otras
          .concat(TABLA_BASE)
          .filter((t) => e.novedades.some((n) => n.nombre_tabla === t))
          .sort()
          .map((t) => `--   LEFT JOIN \`proyecto.dataset_anterior.${t}\` AS ANT_${t} USING (RUT)  -- carga anterior`)
      : []),
    `-- Cliente = ${ES_CLIENTE}; prospecto = lo contrario.`,
    '-- Cada condición es lo que el RUT debe cumplir para seguir; «col IS NULL OR …» = sin dato cuenta como cumple.',
  );
  if (omitidas.length > 0) encabezado.push('--', '-- Reglas activas que no se pueden aplicar:', ...omitidas);

  const sql = [...encabezado, 'WHERE', ...sangrar(cuerpo, 2)].join('\n') + '\n';
  return { sql, avisos };
}

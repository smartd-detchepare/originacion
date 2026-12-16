/**
 * Arma el WHERE (SQL de BigQuery) que filtra los tablones con la configuración publicada en `mantenedor_propuesta`.
 * Es una ayuda para ingeniería de datos: el mantenedor no lo ejecuta. Función pura; la lectura de Spanner está en
 * `where-tablones.ts`.
 *
 * Supuestos (los mismos del AS-IS «Reglas de exclusiones»):
 * - Los tablones se unen por RUT partiendo de ESTRATEGIA y cada uno usa su nombre como alias.
 * - Cliente = ESTRATEGIA.FECHA_MIN_CTA con valor; prospecto = vacío o NULL.
 * - El WHERE escribe cada regla como el BBP: la condición que EXCLUYE al RUT (operador invertido), con las condiciones
 *   unidas por OR y envuelta en `COALESCE(..., FALSE)` para que un NULL no excluya. Las reglas se unen con OR dentro de
 *   un único `NOT ( ... )`: se excluye el RUT si cumple alguna (equivale a unir con AND los `NOT COALESCE` de cada una).
 *   Las que aplican solo a CLIENTE o PROSPECTO anteponen `ES_CLIENTE AND` o `NOT (ES_CLIENTE) AND` a su exclusión.
 * - La tabla `mantenedor_propuesta_condicion` guarda la permanencia (`<=`, `>=`, `<>`); aquí se invierte solo el texto.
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
  /**
   * Para el texto que se guarda en `MANTENEDOR_FILTRO_SQL` y se lee desde otro sistema: las excepciones con
   * `vigente_hasta` llevan su vencimiento dentro del SQL (`CURRENT_DATE('America/Santiago') <= DATE '...'`), así el texto
   * sigue siendo correcto aunque pasen días sin guardar. Las ya vencidas a `fecha` se omiten. El encabezado dice que es
   * la última configuración guardada. Sin la opción, el resultado es el de siempre.
   */
  excepcionesConFecha?: boolean;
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

/** Operador de exclusión: el contrario del de permanencia que guarda la tabla. */
const INVERSO: Record<string, string> = { '<=': '>', '>=': '<', '<>': '=', '>': '<=', '<': '>=', '=': '<>' };

/**
 * Una condición como la escribe el BBP: la expresión que EXCLUYE al RUT (el operador de permanencia invertido). Con
 * `nulo_cumple = true` va sin `IS NULL`: el `NOT COALESCE(..., FALSE)` que envuelve la regla ya hace que un NULL no
 * excluya. Con `nulo_cumple = false` un NULL sí excluye, por eso lleva `col IS NULL OR`.
 */
function exclusionSql(c: {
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
  if (c.operador === 'IS_NULL') return `NOT (${col} IS NULL)`;
  if (c.operador === 'IS_NOT_NULL') return `NOT (${col} IS NOT NULL)`;
  if (COMPARADORES.has(c.operador)) expr = `${col} ${INVERSO[c.operador]!} ${valor()}`;
  else if (c.operador === 'BETWEEN') {
    if (c.valor_corte_hasta === null) throw new Error(`${col}: BETWEEN sin valor_corte_hasta`);
    expr = `NOT (${col} BETWEEN ${valor()} AND ${literal(c.valor_corte_hasta, c.tipo_dato)})`;
  } else if (c.operador === 'IN') {
    const lista = (c.valor_corte ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0)
      .map((v) => literal(v, c.tipo_dato));
    if (lista.length === 0) throw new Error(`${col}: IN sin valores`);
    expr = `NOT (${col} IN (${lista.join(', ')}))`;
  } else throw new Error(`${col}: operador desconocido «${c.operador}»`);
  return c.nulo_cumple ? expr : `(${col} IS NULL OR ${expr})`;
}

/**
 * Plantilla `CMF_SEMANAL`: la regla solo excluye cuando el corte semanal de CMF es más nuevo que el mensual. Si la
 * fecha no es reciente o es NULL, no excluye.
 */
const FECHA_SEMANAL_RECIENTE =
  'SAFE_CAST(CMF.CMF_FECHA_PROCESO AS DATE) > DATE_ADD(SAFE_CAST(CMF.CMF_FECHA_PROCESO_1 AS DATE), INTERVAL 1 MONTH)';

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

/** Fecha de hoy en Santiago, evaluada por BigQuery al ejecutar el texto guardado. */
const HOY_SANTIAGO = "CURRENT_DATE('America/Santiago')";

/**
 * Excepciones de una decisión como bloques unidos con `conector`: primero la lista sin vencimiento y luego una por cada
 * `vigente_hasta` (solo con `conFecha`), cada una con su condición de vigencia dentro del mismo bloque.
 */
function bloquesExcepciones(
  filas: FilaExcepcion[],
  conFecha: boolean,
  operador: 'IN' | 'NOT IN',
  envolver: 'NOT' | '',
): string[][] {
  const bloques: string[][] = [];
  const sinFecha = filas.filter((x) => !conFecha || x.vigente_hasta === null).map((x) => x.rut);
  if (sinFecha.length > 0) bloques.push([`${TABLA_BASE}.RUT ${operador} (`, ...sangrar(listaRut(sinFecha), 2), ')']);
  if (!conFecha) return bloques;
  const porFecha = new Map<string, number[]>();
  for (const x of filas) {
    if (x.vigente_hasta === null) continue;
    porFecha.set(x.vigente_hasta, [...(porFecha.get(x.vigente_hasta) ?? []), x.rut]);
  }
  for (const [fecha, ruts] of [...porFecha].sort(([a], [b]) => a.localeCompare(b))) {
    bloques.push([
      envolver === 'NOT' ? 'NOT (' : '(',
      `  ${TABLA_BASE}.RUT IN (`,
      ...sangrar(listaRut(ruts.sort((a, b) => a - b)), 4),
      '  )',
      `  AND ${HOY_SANTIAGO} <= DATE '${fecha}'`,
      ')',
    ]);
  }
  return bloques;
}

export function generarWhere(e: EntradaWhere): ResultadoWhere {
  const avisos: string[] = [];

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
    const conds = filas
      .filter((f) => f.condicion_id !== null && f.nombre_tabla && f.nombre_columna && f.operador)
      .sort((a, b) => (a.condicion_id ?? 0) - (b.condicion_id ?? 0));
    const sql: string[] = [];
    for (const c of conds) {
      if (c.tipo_dato === null) avisos.push(`${id}: ${c.nombre_tabla}.${c.nombre_columna} no está en la metadata.`);
      sql.push(
        exclusionSql({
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
    let cuerpo: string[] | null = null;
    if (sql.length === 0) avisos.push(`${id} (${r.nombre}): activa pero sin condiciones publicadas; no se aplica.`);
    else {
      const semanal = r.tipo_regla === 'CMF_SEMANAL';
      const excluye = unir(
        sql.map((s) => [s]),
        'OR',
      );
      const interior = semanal
        ? [...(sql.length > 1 ? ['(', ...sangrar(excluye, 2), ')'] : excluye), `AND ${FECHA_SEMANAL_RECIENTE}`]
        : excluye;
      // Reglas que aplican solo a clientes o solo a prospectos: el otro grupo no se excluye. ES_CLIENTE nunca es NULL.
      const grupo = r.aplica_a === 'CLIENTE' ? ES_CLIENTE : r.aplica_a === 'PROSPECTO' ? `NOT (${ES_CLIENTE})` : null;
      const exclusion = grupo
        ? [grupo, ...(interior.length > 1 ? ['AND (', ...sangrar(interior, 2), ')'] : [`AND ${interior[0]!}`])]
        : interior;
      cuerpo = [
        'COALESCE(',
        ...sangrar(exclusion, 2).map((l, i, a) => (i === a.length - 1 ? `${l},` : l)),
        '  FALSE',
        ')',
      ];
    }
    if (!cuerpo) {
      omitidas.push(comentario(`-- ${id} · ${r.nombre}: no se aplica. ${r.descripcion ?? ''}`));
      continue;
    }
    const excluye = `-- Excluye si se cumple ${sql.length > 1 ? 'alguna condición' : 'la condición'}; sin dato no excluye`;
    const nota =
      r.tipo_regla === 'CMF_SEMANAL'
        ? ['-- CMF_SEMANAL: solo se evalúa si el corte semanal es más nuevo que el mensual']
        : [];
    bloquesReglas.push([cabecera, excluye, ...nota, ...cuerpo]);
  }

  // Novedades (solo envío NORMAL): el RUT pasa si al menos una columna cambió respecto de la carga anterior.
  const masivo = e.control?.tipo_envio === 'MASIVO';
  let bloqueNovedades: string[] | null = null;
  if (e.incluirNovedades && !masivo) {
    const exprs: string[] = [];
    for (const n of e.novedades) {
      const col = `${n.nombre_tabla}.${n.nombre_columna}`;
      const ant = `ANT_${n.nombre_tabla}.${n.nombre_columna}`;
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

  // Filtros: un solo NOT con las reglas unidas con OR (se excluye si cumple alguna) y las novedades unidas con AND.
  const bloqueReglas =
    bloquesReglas.length > 0
      ? [
          '-- Restricciones: se excluye el RUT si cumple alguna regla (unidas con OR); sin dato no excluye',
          'NOT (',
          ...sangrar(unir(bloquesReglas, 'OR'), 2),
          ')',
        ]
      : null;
  const filtros = [...(bloqueReglas ? [bloqueReglas] : []), ...(bloqueNovedades ? [bloqueNovedades] : [])];
  let cuerpo: string[] = filtros.length > 0 ? unir(filtros, 'AND') : ['TRUE  -- no hay reglas activas'];
  const conFecha = e.excepcionesConFecha === true;
  const notaFecha = conFecha && vigentes.some((x) => x.vigente_hasta !== null);
  if (siempre.length > 0) {
    cuerpo = [
      `-- Excepciones SIEMPRE (${siempre.length}): se envían aunque no pasen los filtros` +
        (notaFecha ? ' · las que tienen fecha valen hasta ese día (inclusive)' : ''),
      ...unir(
        [
          ...bloquesExcepciones(
            vigentes.filter((x) => x.decision === 'SIEMPRE').sort((a, b) => a.rut - b.rut),
            conFecha,
            'IN',
            '',
          ),
          ['(', ...sangrar(cuerpo, 2), ')'],
        ],
        'OR',
      ),
    ];
  }
  if (nunca.length > 0) {
    cuerpo = [
      `-- Excepciones NUNCA (${nunca.length}): no se envían` +
        (notaFecha ? ' · las que tienen fecha valen hasta ese día (inclusive)' : ''),
      ...unir(
        [
          ...bloquesExcepciones(
            vigentes.filter((x) => x.decision === 'NUNCA').sort((a, b) => a.rut - b.rut),
            conFecha,
            'NOT IN',
            'NOT',
          ),
          ['(', ...sangrar(cuerpo, 2), ')'],
        ],
        'AND',
      ),
    ];
  }

  // Encabezado con el estado del envío.
  const activas = bloquesReglas.length;
  const encabezado = [
    e.excepcionesConFecha === true
      ? `-- Filtro de los tablones: última configuración guardada en mantenedor_propuesta, generado el ${e.fecha}.`
      : `-- Filtro de los tablones generado desde mantenedor_propuesta para el proceso del ${e.fecha}.`,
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
  if (omitidas.length > 0) encabezado.push('--', '-- Reglas activas que no se pueden aplicar:', ...omitidas);

  const sql = [...encabezado, 'WHERE', ...sangrar(cuerpo, 2)].join('\n') + '\n';
  return { sql, avisos };
}

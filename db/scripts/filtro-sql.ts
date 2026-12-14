import type { Database } from '@google-cloud/spanner';
import {
  generarWhere,
  type EntradaWhere,
  type FilaControl,
  type FilaExcepcion,
  type FilaNovedad,
  type FilaReglaVigente,
} from '@originacion/contracts';

type LecturaWhere = Pick<EntradaWhere, 'reglas' | 'novedades' | 'excepciones' | 'parametros' | 'control'>;

async function consultar<T>(base: Database, sql: string, params: Record<string, unknown> = {}): Promise<T[]> {
  const [r] = await base.run({ sql, params, json: true });
  return r as T[];
}

/** Lo publicado en el schema `S` que necesita `generarWhere` (las mismas consultas que `where-tablones` y la API). */
export async function leerParaWhere(base: Database, S: string, fecha: string): Promise<LecturaWhere> {
  const reglas = await consultar<FilaReglaVigente>(
    base,
    `SELECT v.regla_id, v.version, v.nombre, r.descripcion, v.tipo_regla, v.aplica_a, v.motivo_exclusion,
            v.efecto_oferta, v.condicion_id, v.nombre_tabla, v.nombre_columna, v.tipo_dato, v.operador,
            v.valor_corte, v.valor_corte_hasta, v.nulo_cumple
     FROM ${S}.V_REGLAS_VIGENTES AS v
     JOIN ${S}.MANTENEDOR_REGLAS_FILTRO AS r ON r.regla_id = v.regla_id AND r.version = v.version
     ORDER BY v.regla_id, v.condicion_id`,
  );
  const novedades = await consultar<FilaNovedad>(
    base,
    `SELECT n.nombre_tabla, n.nombre_columna, m.TIPO_DATO_BQ AS tipo_dato, n.tipo_novedad,
            CAST(n.monto_minimo AS STRING) AS monto_minimo, n.meses_minimos
     FROM ${S}.MANTENEDOR_NOVEDADES_FILTRO AS n
     LEFT JOIN ${S}.METADATA_TABLONES_ORIGINACION AS m
       ON m.NOMBRE_TABLA = n.nombre_tabla AND m.NOMBRE_COLUMNA = n.nombre_columna
     WHERE n.estado_activo
     ORDER BY n.nombre_tabla, n.nombre_columna`,
  );
  const excepciones = await consultar<FilaExcepcion>(
    base,
    `SELECT rut, decision, CAST(vigente_hasta AS STRING) AS vigente_hasta FROM ${S}.MANTENEDOR_EXCEPCION_RUT`,
  );
  const parametros = Object.fromEntries(
    (
      await consultar<{ parametro: string; valor: string }>(
        base,
        `SELECT parametro, valor FROM ${S}.MANTENEDOR_PARAMETROS_PROCESO`,
      )
    ).map((p) => [p.parametro, p.valor]),
  );
  const [control] = await consultar<FilaControl>(
    base,
    `SELECT CAST(fecha_desde AS STRING) AS fecha_desde, solicitar_pausa, tipo_envio, motivo_operacion
     FROM ${S}.MANTENEDOR_CONTROL_PAUSA
     WHERE fecha_desde <= CAST(@fecha AS DATE)
     ORDER BY fecha_desde DESC LIMIT 1`,
    { fecha },
  );
  return {
    reglas: reglas.map((f) => ({ ...f, version: Number(f.version) })),
    novedades,
    excepciones: excepciones.map((f) => ({ ...f, rut: Number(f.rut) })),
    parametros,
    control: control ?? null,
  };
}

/** El texto sin su primera línea (la fecha de generación), para comparar solo lo que cambia el filtro. */
const sinEncabezadoDeFecha = (sql: string): string => sql.slice(sql.indexOf('\n') + 1);

/**
 * Deja en `MANTENEDOR_FILTRO_SQL` el WHERE de lo publicado (mismo texto que la API en cada guardado) y una sola fila
 * con `estado = true`: la de `generado_en` más reciente. Si el texto cambió, agrega fila (las anteriores pasan a
 * `false`); si no cambió pero la última estaba en `false` (base recién migrada a V009), solo la marca vigente.
 * Devuelve `true` si agregó una fila. Va después de publicar: las escrituras de `publicarPropuesta` son mutaciones y
 * no se pueden releer dentro de su transacción.
 */
export async function guardarFiltroSql(base: Database, S: string, hoy: string, por: string): Promise<boolean> {
  const publicado = await leerParaWhere(base, S, hoy);
  const { sql, avisos } = generarWhere({
    fecha: hoy,
    ...publicado,
    incluirNovedades: false,
    excepcionesConFecha: true,
  });
  const [ultimo] = await consultar<{ generado_en: string; sql_where: string; estado: boolean }>(
    base,
    `SELECT FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E*SZ', generado_en, 'UTC') AS generado_en, sql_where, estado
     FROM ${S}.MANTENEDOR_FILTRO_SQL ORDER BY generado_en DESC LIMIT 1`,
  );
  const igual = ultimo !== undefined && sinEncabezadoDeFecha(ultimo.sql_where) === sinEncabezadoDeFecha(sql);
  if (igual && ultimo.estado) return false;
  await base.runTransactionAsync(async (tx) => {
    // Primero se apaga lo vigente: después del PENDING_COMMIT_TIMESTAMP no se puede volver a tocar la tabla.
    await tx.runUpdate({ sql: `UPDATE ${S}.MANTENEDOR_FILTRO_SQL SET estado = FALSE WHERE estado` });
    if (igual) {
      await tx.runUpdate({
        sql: `UPDATE ${S}.MANTENEDOR_FILTRO_SQL SET estado = TRUE WHERE generado_en = TIMESTAMP(@generadoEn)`,
        params: { generadoEn: ultimo.generado_en },
        types: { generadoEn: 'string' },
      });
    } else {
      await tx.runUpdate({
        sql: `INSERT INTO ${S}.MANTENEDOR_FILTRO_SQL (generado_en, sql_where, avisos, generado_por, estado)
              VALUES (PENDING_COMMIT_TIMESTAMP(), @sqlWhere, @avisos, @por, TRUE)`,
        params: { sqlWhere: sql, avisos, por },
        types: { sqlWhere: 'string', avisos: { type: 'array', child: { type: 'string' } }, por: 'string' },
      });
    }
    await tx.commit();
  });
  return !igual;
}

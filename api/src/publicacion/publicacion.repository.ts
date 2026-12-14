import { Inject, Injectable } from '@nestjs/common';
import { Spanner } from '@google-cloud/spanner';
import type {
  ColumnaMetadata,
  EntradaWhere,
  FilaControl,
  FilaExcepcion,
  FilaNovedad,
  FilaReglaVigente,
} from '@originacion/contracts';
import type { Registro, PlanPublicacion, PlanTabla, Publicado } from './comparacion.js';
import type { Tx } from '../spanner/index.js';

export const PUBLICACION_SCHEMA = Symbol('PUBLICACION_SCHEMA');

type TipoCol = 'string' | 'int64' | 'bool' | 'timestamp' | 'date' | 'numeric';
interface Tabla {
  nombre: string;
  clave: readonly string[];
  cols: Record<string, TipoCol>;
}

const REGLAS: Tabla = {
  nombre: 'MANTENEDOR_REGLAS_FILTRO',
  clave: ['regla_id', 'version'],
  cols: {
    regla_id: 'string',
    version: 'int64',
    nombre: 'string',
    descripcion: 'string',
    tipo_regla: 'string',
    aplica_a: 'string',
    motivo_exclusion: 'string',
    efecto_oferta: 'string',
    estado_activo: 'bool',
    fecha_aplicacion: 'timestamp',
    usuario_aplicador: 'string',
    fecha_desactivacion: 'timestamp',
    usuario_desactivador: 'string',
  },
};
const CONDICIONES: Tabla = {
  nombre: 'MANTENEDOR_REGLAS_CONDICION',
  clave: ['regla_id', 'version', 'condicion_id'],
  cols: {
    regla_id: 'string',
    version: 'int64',
    condicion_id: 'int64',
    nombre_tabla: 'string',
    nombre_columna: 'string',
    operador: 'string',
    valor_corte: 'string',
    valor_corte_hasta: 'string',
    nulo_cumple: 'bool',
  },
};
const NOVEDADES: Tabla = {
  nombre: 'MANTENEDOR_NOVEDADES_FILTRO',
  clave: ['nombre_tabla', 'nombre_columna'],
  cols: {
    nombre_tabla: 'string',
    nombre_columna: 'string',
    tipo_novedad: 'string',
    monto_minimo: 'numeric',
    meses_minimos: 'int64',
    descripcion: 'string',
    estado_activo: 'bool',
    fecha_actualizacion: 'timestamp',
    usuario_actualizador: 'string',
  },
};
const EXCEPCIONES: Tabla = {
  nombre: 'MANTENEDOR_EXCEPCION_RUT',
  clave: ['rut'],
  cols: {
    rut: 'int64',
    dv: 'string',
    decision: 'string',
    motivo: 'string',
    vigente_hasta: 'date',
    fecha_actualizacion: 'timestamp',
    usuario_actualizador: 'string',
  },
};
const PARAMETROS: Tabla = {
  nombre: 'MANTENEDOR_PARAMETROS_PROCESO',
  clave: ['parametro'],
  cols: {
    parametro: 'string',
    valor: 'string',
    tipo_dato: 'string',
    descripcion: 'string',
    fecha_actualizacion: 'timestamp',
    usuario_actualizador: 'string',
  },
};
const CONTROL: Tabla = {
  nombre: 'MANTENEDOR_CONTROL_PAUSA',
  clave: ['fecha_desde'],
  cols: {
    fecha_desde: 'date',
    solicitar_pausa: 'bool',
    tipo_envio: 'string',
    motivo_operacion: 'string',
    fecha_actualizacion: 'timestamp',
    usuario_operador: 'string',
  },
};

/** Una fila de `MANTENEDOR_FILTRO_SQL` (V008): el WHERE guardado en un guardado que publicó. */
export interface FiltroSqlGuardado {
  /** Instante del guardado, ISO UTC. */
  generado_en: string;
  sql_where: string;
  avisos: string[];
  generado_por: string | null;
  /** `true` solo en la última fila (la vigente); el otro sistema lee con `WHERE estado`. */
  estado: boolean;
}

/** Valor de una columna como parámetro de Spanner (los `null` llevan tipo explícito aparte). */
function aParam(valor: unknown, tipo: TipoCol): unknown {
  if (valor === null || valor === undefined) return null;
  switch (tipo) {
    case 'int64':
      return Number(valor);
    case 'bool':
      return valor === true;
    case 'timestamp':
      return valor instanceof Date ? valor : new Date(String(valor));
    case 'date':
      return Spanner.date(String(valor).slice(0, 10));
    case 'numeric':
      return Spanner.numeric(String(valor));
    default:
      return String(valor);
  }
}

interface Sentencia {
  sql: string;
  params: Record<string, unknown>;
  tipos: Record<string, string>;
}

/**
 * Único lugar con SQL del schema publicado (V004). Los valores viajan siempre como parámetros; el nombre del schema es
 * un identificador (no puede ser parámetro) y llega solo desde `PUBLICACION_SCHEMA`, ya validado al arrancar.
 */
@Injectable()
export class PublicacionRepository {
  private readonly S: string;

  constructor(@Inject(PUBLICACION_SCHEMA) schema: string) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(schema)) throw new Error('PUBLICACION_SCHEMA inválido');
    this.S = `\`${schema}\``;
  }

  private t(tabla: Tabla): string {
    return `${this.S}.${tabla.nombre}`;
  }

  async leerMetadata(tx: Pick<Tx, 'consultar'>): Promise<ColumnaMetadata[]> {
    return tx.consultar<ColumnaMetadata & Record<string, unknown>>(
      `SELECT NOMBRE_TABLA, NOMBRE_COLUMNA, TIPO_DATO_BQ FROM ${this.S}.METADATA_TABLONES_ORIGINACION`,
    );
  }

  /** Lo publicado que necesita `generarWhere`: reglas vigentes, novedades activas, excepciones, parámetros y control a `fecha`. */
  async leerParaWhere(
    tx: Pick<Tx, 'consultar'>,
    fecha: string,
  ): Promise<Pick<EntradaWhere, 'reglas' | 'novedades' | 'excepciones' | 'parametros' | 'control'>> {
    const reglas = await tx.consultar<FilaReglaVigente & Record<string, unknown>>(
      `SELECT v.regla_id, v.version, v.nombre, r.descripcion, v.tipo_regla, v.aplica_a, v.motivo_exclusion,
              v.efecto_oferta, v.condicion_id, v.nombre_tabla, v.nombre_columna, v.tipo_dato, v.operador,
              v.valor_corte, v.valor_corte_hasta, v.nulo_cumple
       FROM ${this.S}.V_REGLAS_VIGENTES AS v
       JOIN ${this.t(REGLAS)} AS r ON r.regla_id = v.regla_id AND r.version = v.version
       ORDER BY v.regla_id, v.condicion_id`,
    );
    const novedades = await tx.consultar<FilaNovedad & Record<string, unknown>>(
      `SELECT n.nombre_tabla, n.nombre_columna, m.TIPO_DATO_BQ AS tipo_dato, n.tipo_novedad,
              CAST(n.monto_minimo AS STRING) AS monto_minimo, n.meses_minimos
       FROM ${this.t(NOVEDADES)} AS n
       LEFT JOIN ${this.S}.METADATA_TABLONES_ORIGINACION AS m
         ON m.NOMBRE_TABLA = n.nombre_tabla AND m.NOMBRE_COLUMNA = n.nombre_columna
       WHERE n.estado_activo
       ORDER BY n.nombre_tabla, n.nombre_columna`,
    );
    const excepciones = await tx.consultar<FilaExcepcion & Record<string, unknown>>(
      `SELECT rut, decision, CAST(vigente_hasta AS STRING) AS vigente_hasta FROM ${this.t(EXCEPCIONES)}`,
    );
    const parametros = await tx.consultar<{ parametro: string; valor: string } & Record<string, unknown>>(
      `SELECT parametro, valor FROM ${this.t(PARAMETROS)}`,
    );
    const [control] = await tx.consultar<FilaControl & Record<string, unknown>>(
      `SELECT CAST(fecha_desde AS STRING) AS fecha_desde, solicitar_pausa, tipo_envio, motivo_operacion
       FROM ${this.t(CONTROL)}
       WHERE fecha_desde <= CAST(@fecha AS DATE)
       ORDER BY fecha_desde DESC LIMIT 1`,
      { fecha },
    );
    return {
      reglas: reglas.map((f) => ({ ...f, version: Number(f.version) })),
      novedades,
      excepciones: excepciones.map((f) => ({ ...f, rut: Number(f.rut) })),
      parametros: Object.fromEntries(parametros.map((p) => [p.parametro, p.valor])),
      control: control ?? null,
    };
  }

  /** Última fila de `MANTENEDOR_FILTRO_SQL` (`null` si aún no hay guardados desde V008). */
  async leerUltimoFiltroSql(tx: Pick<Tx, 'consultar'>): Promise<FiltroSqlGuardado | null> {
    const [fila] = await tx.consultar<
      {
        generado_en: string;
        sql_where: string;
        avisos: string[] | null;
        generado_por: string | null;
        estado: boolean;
      } & Record<string, unknown>
    >(
      `SELECT FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E*SZ', generado_en, 'UTC') AS generado_en, sql_where, avisos, generado_por, estado
       FROM ${this.S}.MANTENEDOR_FILTRO_SQL ORDER BY generado_en DESC LIMIT 1`,
    );
    return fila === undefined ? null : { ...fila, avisos: fila.avisos ?? [] };
  }

  /** Deja en `false` todas las filas vigentes de `MANTENEDOR_FILTRO_SQL`. Va antes de insertar: después no se puede tocar. */
  async apagarEstadoFiltroSql(tx: Tx): Promise<void> {
    await tx.ejecutar(`UPDATE ${this.S}.MANTENEDOR_FILTRO_SQL SET estado = FALSE WHERE estado`);
  }

  /** Marca como vigente (`estado = true`) la fila con ese `generado_en` (ISO UTC, tal como lo devuelve `leerUltimoFiltroSql`). */
  async marcarVigenteFiltroSql(tx: Tx, generadoEn: string): Promise<void> {
    await tx.ejecutar(
      `UPDATE ${this.S}.MANTENEDOR_FILTRO_SQL SET estado = TRUE WHERE generado_en = TIMESTAMP(@generadoEn)`,
      { generadoEn },
      { generadoEn: 'string' },
    );
  }

  /** Agrega la fila vigente (`estado = true`) a `MANTENEDOR_FILTRO_SQL` con la hora del commit. Se lee y se apaga el resto antes: no se puede releer después. */
  async insertarFiltroSql(tx: Tx, sqlWhere: string, avisos: readonly string[], correo: string): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO ${this.S}.MANTENEDOR_FILTRO_SQL (generado_en, sql_where, avisos, generado_por, estado)
       VALUES (PENDING_COMMIT_TIMESTAMP(), @sqlWhere, @avisos, @correo, TRUE)`,
      { sqlWhere, avisos: [...avisos], correo },
      { sqlWhere: 'string', avisos: { type: 'array', child: { type: 'string' } }, correo: 'string' },
    );
  }

  /** Lo publicado que hace falta para comparar. Las excepciones solo se leen con `conExcepciones`. */
  async leerPublicado(tx: Pick<Tx, 'consultar'>, conExcepciones: boolean): Promise<Publicado> {
    const ultima = `r.version = (SELECT MAX(v.version) FROM ${this.t(REGLAS)} AS v WHERE v.regla_id = r.regla_id)`;
    const reglas = await tx.consultar(
      `SELECT r.regla_id, r.version, r.nombre, r.descripcion, r.tipo_regla, r.aplica_a, r.motivo_exclusion,
              r.efecto_oferta, r.estado_activo
       FROM ${this.t(REGLAS)} AS r WHERE ${ultima}`,
    );
    const condiciones = await tx.consultar(
      `SELECT c.regla_id, c.version, c.condicion_id, c.nombre_tabla, c.nombre_columna, c.operador, c.valor_corte,
              c.valor_corte_hasta, c.nulo_cumple
       FROM ${this.t(CONDICIONES)} AS c JOIN ${this.t(REGLAS)} AS r ON r.regla_id = c.regla_id AND r.version = c.version
       WHERE ${ultima}`,
    );
    const novedades = await tx.consultar(
      `SELECT nombre_tabla, nombre_columna, tipo_novedad, CAST(monto_minimo AS STRING) AS monto_minimo, meses_minimos, descripcion, estado_activo
       FROM ${this.t(NOVEDADES)}`,
    );
    const parametros = await tx.consultar(`SELECT parametro, valor, tipo_dato, descripcion FROM ${this.t(PARAMETROS)}`);
    const excepciones = conExcepciones
      ? await tx.consultar(
          `SELECT rut, dv, decision, motivo, CAST(vigente_hasta AS STRING) AS vigente_hasta FROM ${this.t(EXCEPCIONES)}`,
        )
      : null;
    const control = await tx.consultar(
      `SELECT CAST(fecha_desde AS STRING) AS fecha_desde, solicitar_pausa, tipo_envio, motivo_operacion
       FROM ${this.t(CONTROL)}`,
    );
    return { reglas, condiciones, novedades, parametros, excepciones, control };
  }

  /** Escribe el plan en una sola llamada (batchUpdate). Reglas antes que sus condiciones (INTERLEAVE). */
  async aplicar(tx: Tx, plan: PlanPublicacion): Promise<void> {
    const sentencias: Sentencia[] = [
      ...plan.reglas.map((f) => this.insertar(REGLAS, f)),
      ...plan.condiciones.map((f) => this.insertar(CONDICIONES, f)),
      ...this.deTabla(NOVEDADES, plan.novedades),
      ...this.deTabla(PARAMETROS, plan.parametros),
      ...(plan.excepciones === null ? [] : this.deTabla(EXCEPCIONES, plan.excepciones)),
      ...this.deTabla(CONTROL, plan.control),
    ];
    await tx.ejecutarLote(sentencias);
  }

  private deTabla(tabla: Tabla, plan: PlanTabla): Sentencia[] {
    return [
      ...plan.borrar.map((f) => this.borrar(tabla, f)),
      ...plan.actualizar.map((f) => this.actualizar(tabla, f)),
      ...plan.insertar.map((f) => this.insertar(tabla, f)),
    ];
  }

  private params(tabla: Tabla, fila: Registro, columnas: readonly string[]): Pick<Sentencia, 'params' | 'tipos'> {
    const params: Record<string, unknown> = {};
    const tipos: Record<string, string> = {};
    for (const c of columnas) {
      const tipo = tabla.cols[c] as TipoCol;
      params[c] = aParam(fila[c], tipo);
      tipos[c] = tipo;
    }
    return { params, tipos };
  }

  private insertar(tabla: Tabla, fila: Registro): Sentencia {
    const columnas = Object.keys(tabla.cols);
    return {
      sql: `INSERT INTO ${this.t(tabla)} (${columnas.join(', ')}) VALUES (${columnas.map((c) => `@${c}`).join(', ')})`,
      ...this.params(tabla, fila, columnas),
    };
  }

  private actualizar(tabla: Tabla, fila: Registro): Sentencia {
    const columnas = Object.keys(tabla.cols);
    const valores = columnas.filter((c) => !tabla.clave.includes(c));
    return {
      sql: `UPDATE ${this.t(tabla)} SET ${valores.map((c) => `${c} = @${c}`).join(', ')} WHERE ${tabla.clave
        .map((c) => `${c} = @${c}`)
        .join(' AND ')}`,
      ...this.params(tabla, fila, columnas),
    };
  }

  private borrar(tabla: Tabla, clave: Registro): Sentencia {
    return {
      sql: `DELETE FROM ${this.t(tabla)} WHERE ${tabla.clave.map((c) => `${c} = @${c}`).join(' AND ')}`,
      ...this.params(tabla, clave, tabla.clave),
    };
  }
}

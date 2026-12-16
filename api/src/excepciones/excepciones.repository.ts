import { Injectable } from '@nestjs/common';
import { Spanner } from '@google-cloud/spanner';
import { ExcepcionSchema, type Excepcion, type TipoExcepcion, type Usuario } from '@originacion/contracts';
import { SpannerService, type Fila, type Tx } from '../spanner/index.js';

/** Algo que sabe leer: la transacción de `runInTransaction` o, sin ella, el cliente (lectura de un solo uso). */
export type Lector = Pick<Tx, 'consultar'>;

const COLUMNAS = `rut, tipo, motivo, vigente_hasta, version, creado_por, creado_nombre, creado_en,
  actualizado_por, actualizado_en`;

interface FilaExcepcion extends Fila {
  rut: string;
  tipo: string;
  motivo: string;
  vigente_hasta: string | Date | { value?: string } | null;
  version: number | string;
  creado_por: string;
  creado_nombre: string;
  creado_en: string | Date;
  actualizado_por: string;
  actualizado_en: string | Date;
}

/** Fila de `excepcion_rut` sin el estado vigente/vencida (lo calcula el servicio con el reloj de negocio). */
export type FilaExcepcionLeida = Omit<Excepcion, 'estado'>;

/** `DATE` llega como texto `YYYY-MM-DD` (o como objeto de fecha de Spanner según el modo del cliente). */
function fechaDia(valor: FilaExcepcion['vigente_hasta']): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'string') return valor.slice(0, 10);
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return typeof valor.value === 'string' ? valor.value.slice(0, 10) : null;
}

const iso = (valor: string | Date): string => new Date(valor).toISOString();

/** Fila → contrato (sin `estado`). Si la fila no cumple el contrato falla sin incluir sus valores (hay un RUT). */
function aExcepcion(fila: FilaExcepcion): FilaExcepcionLeida {
  const resultado = ExcepcionSchema.omit({ estado: true }).safeParse({
    rut: fila.rut,
    tipo: fila.tipo,
    motivo: fila.motivo,
    vigenteHasta: fechaDia(fila.vigente_hasta),
    version: Number(fila.version),
    creadoPor: fila.creado_por,
    creadoNombre: fila.creado_nombre,
    creadoEn: iso(fila.creado_en),
    actualizadoPor: fila.actualizado_por,
    actualizadoEn: iso(fila.actualizado_en),
  });
  if (!resultado.success) throw new Error('Una excepción guardada no cumple el contrato');
  return resultado.data;
}

/** Filtros del listado: se traducen a SQL con parámetros (el texto del usuario nunca se concatena). */
export interface FiltroListado {
  tipo?: TipoExcepcion;
  /** Texto en minúscula: se busca en el motivo y en el nombre de quien agregó. */
  texto?: string;
  /** Texto sin puntos, guion ni espacios, en minúscula: se busca en el RUT. */
  rut?: string;
}

function condiciones(filtro: FiltroListado): { sql: string; params: Record<string, unknown> } {
  const partes: string[] = [];
  const params: Record<string, unknown> = {};
  if (filtro.tipo !== undefined) {
    partes.push('tipo = @tipo');
    params['tipo'] = filtro.tipo;
  }
  const busqueda: string[] = [];
  if (filtro.texto) {
    busqueda.push('STRPOS(LOWER(motivo), @texto) > 0', 'STRPOS(LOWER(creado_nombre), @texto) > 0');
    params['texto'] = filtro.texto;
  }
  if (filtro.rut) {
    busqueda.push(`STRPOS(LOWER(REPLACE(rut, '-', '')), @rut) > 0`);
    params['rut'] = filtro.rut;
  }
  if (busqueda.length > 0) partes.push(`(${busqueda.join(' OR ')})`);
  return { sql: partes.length > 0 ? ` WHERE ${partes.join(' AND ')}` : '', params };
}

/** Datos que se escriben de un RUT (sin versión ni autoría). */
export interface DatosExcepcion {
  tipo: TipoExcepcion;
  motivo: string;
  vigenteHasta: string | null;
}

const TIPOS_FECHA = { vigenteHasta: 'date' } as const;
const fecha = (v: string | null): unknown => (v === null ? null : Spanner.date(v));

/** Todo el SQL de `excepcion_rut`. Los RUT solo viajan como parámetros. */
@Injectable()
export class ExcepcionesRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** Una página del listado, la más reciente primero (como el prototipo), y el total que cumple el filtro. */
  async listar(
    filtro: FiltroListado,
    pagina: number,
    tamano: number,
  ): Promise<{ filas: FilaExcepcionLeida[]; total: number }> {
    const { sql, params } = condiciones(filtro);
    const [conteo] = await this.spanner.consultar<{ n: number | string }>(
      `SELECT COUNT(*) AS n FROM mantenedor_config.excepcion_rut${sql}`,
      params,
    );
    const filas = await this.spanner.consultar<FilaExcepcion>(
      `SELECT ${COLUMNAS} FROM mantenedor_config.excepcion_rut${sql} ORDER BY creado_en DESC, rut LIMIT @limite OFFSET @desplazamiento`,
      { ...params, limite: tamano, desplazamiento: (pagina - 1) * tamano },
      { limite: 'int64', desplazamiento: 'int64' },
    );
    return { filas: filas.map(aExcepcion), total: Number(conteo?.n ?? 0) };
  }

  /** Las filas de esos RUT (las que existan). Sin `tx` lee fuera de transacción (se usa tras el commit). */
  async leer(ruts: readonly string[], tx?: Lector): Promise<FilaExcepcionLeida[]> {
    if (ruts.length === 0) return [];
    const filas = await (tx ?? this.spanner).consultar<FilaExcepcion>(
      `SELECT ${COLUMNAS} FROM mantenedor_config.excepcion_rut WHERE rut IN UNNEST(@ruts)`,
      { ruts: [...ruts] },
      { ruts: { type: 'array', child: { type: 'string' } } },
    );
    return filas.map(aExcepcion);
  }

  /** Todas las filas (para publicar al proceso). Solo dentro de la transacción, antes de cualquier DML. */
  async leerTodas(tx: Lector): Promise<FilaExcepcionLeida[]> {
    const filas = await tx.consultar<FilaExcepcion>(`SELECT ${COLUMNAS} FROM mantenedor_config.excepcion_rut`);
    return filas.map(aExcepcion);
  }

  /** Inserta un RUT nuevo con versión 1. */
  async insertar(tx: Tx, rut: string, datos: DatosExcepcion, usuario: Usuario): Promise<void> {
    const afectadas = await tx.ejecutar(
      `INSERT INTO mantenedor_config.excepcion_rut
         (rut, tipo, motivo, vigente_hasta, version, creado_por, creado_nombre, creado_en, actualizado_por, actualizado_en)
       VALUES
         (@rut, @tipo, @motivo, @vigenteHasta, 1, @por, @porNombre, PENDING_COMMIT_TIMESTAMP(), @por,
          PENDING_COMMIT_TIMESTAMP())`,
      {
        rut,
        tipo: datos.tipo,
        motivo: datos.motivo,
        vigenteHasta: fecha(datos.vigenteHasta),
        por: usuario.correo,
        porNombre: usuario.nombre,
      },
      TIPOS_FECHA,
    );
    if (afectadas !== 1) throw new Error('No se pudo insertar la excepción');
  }

  /** Actualiza un RUT si sigue en la versión base; deja `version + 1`. Si no se actualiza, lanza error (rollback). */
  async actualizar(tx: Tx, rut: string, versionBase: number, datos: DatosExcepcion, usuario: Usuario): Promise<void> {
    const afectadas = await tx.ejecutar(
      `UPDATE mantenedor_config.excepcion_rut
       SET tipo = @tipo, motivo = @motivo, vigente_hasta = @vigenteHasta, version = version + 1,
           actualizado_por = @por, actualizado_en = PENDING_COMMIT_TIMESTAMP()
       WHERE rut = @rut AND version = @versionBase`,
      {
        rut,
        versionBase,
        tipo: datos.tipo,
        motivo: datos.motivo,
        vigenteHasta: fecha(datos.vigenteHasta),
        por: usuario.correo,
      },
      { ...TIPOS_FECHA, versionBase: 'int64' },
    );
    if (afectadas !== 1) throw new Error('No se pudo actualizar la excepción');
  }

  /** Borra un RUT si sigue en la versión base. */
  async eliminar(tx: Tx, rut: string, versionBase: number): Promise<void> {
    const afectadas = await tx.ejecutar(
      `DELETE FROM mantenedor_config.excepcion_rut WHERE rut = @rut AND version = @versionBase`,
      { rut, versionBase },
      { versionBase: 'int64' },
    );
    if (afectadas !== 1) throw new Error('No se pudo quitar la excepción');
  }
}

import { Injectable } from '@nestjs/common';
import { ZONA_NEGOCIO, type ActividadFiltros, type Evento } from '@originacion/contracts';
import { SpannerService, type Fila } from '../spanner/index.js';

/** Fila de la unión de eventos (alias en camelCase; TIMESTAMP ya parseado por el cliente). */
interface FilaEvento extends Fila {
  id: string;
  tipo: Evento['tipo'];
  en: string | Date;
  usuario: string | null;
  usuarioNombre: string | null;
  seccion: Evento['seccion'];
  entidadId: string | null;
  nombre: string | null;
  accion: string | null;
  antes: unknown;
  despues: unknown;
  version: number | string | null;
  loteId: string | null;
  comentario: string | null;
  sobrescribio: string | null;
  detalle: string | null;
}

/**
 * Unión de las tres fuentes en una forma común. Textos fijos de la interfaz (iguales al prototipo):
 * el detalle se arma aquí para que la búsqueda `q` encuentre lo mismo que ve el usuario.
 *
 * Privacidad: en `excepcion_rut` el RUT vive solo en `auditoria.entidad_id`. Aquí NO se selecciona (`entidadId`
 * sale nulo), el nombre es genérico y `q` nunca lo mira; `antes`/`despues` de excepciones tampoco lo llevan.
 */
const SQL_EVENTOS = `
  SELECT
    a.id AS id,
    CASE WHEN a.sobrescribio IS NOT NULL THEN 'conflicto'
         WHEN a.seccion = 'proceso' THEN 'proceso'
         ELSE 'cambio' END AS tipo,
    a.commit_ts AS en,
    a.usuario AS usuario,
    a.usuario_nombre AS usuarioNombre,
    a.seccion AS seccion,
    IF(a.entidad = 'excepcion_rut', CAST(NULL AS STRING), a.entidad_id) AS entidadId,
    IF(a.entidad = 'excepcion_rut', 'Excepción por RUT', COALESCE(f.nombre, p.nombre, a.entidad_id)) AS nombre,
    a.accion AS accion,
    a.antes AS antes,
    a.despues AS despues,
    a.version AS version,
    a.lote_id AS loteId,
    a.comentario AS comentario,
    a.sobrescribio AS sobrescribio,
    CASE
      WHEN a.entidad = 'excepcion_rut' THEN
        CASE a.accion WHEN 'crear' THEN 'Excepción por RUT agregada'
                      WHEN 'eliminar' THEN 'Excepción por RUT quitada'
                      ELSE 'Excepción por RUT modificada' END
      WHEN a.sobrescribio IS NOT NULL THEN
        CONCAT(COALESCE(f.nombre, p.nombre, a.entidad_id), ': conservó su versión sobre la de ', a.sobrescribio)
      WHEN a.seccion = 'proceso' THEN
        CASE a.accion WHEN 'detener' THEN 'Proceso detenido (risk-start)'
                      WHEN 'reactivar' THEN 'Proceso reactivado'
                      ELSE 'Proceso modificado' END
      ELSE CONCAT(COALESCE(f.nombre, p.nombre, a.entidad_id), ': ',
        CASE a.accion WHEN 'activar' THEN 'Activada'
                      WHEN 'desactivar' THEN 'Desactivada'
                      ELSE 'Valor modificado' END)
    END AS detalle
  FROM auditoria a
  LEFT JOIN filtro f ON a.entidad = 'filtro' AND f.id = a.entidad_id
  LEFT JOIN parametro_proceso p ON a.entidad = 'parametro_proceso' AND p.id = a.entidad_id
  UNION ALL
  SELECT
    e.id,
    'ejecucion',
    COALESCE(e.inicio, TIMESTAMP(e.fecha, '${ZONA_NEGOCIO}')),
    'Sistema',
    'Sistema',
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    IF(e.tipo = 'MENSUAL_TODOS', 'Novedades todos', 'Novedades clientes'),
    e.resultado,
    CAST(NULL AS JSON),
    CAST(NULL AS JSON),
    e.config_version,
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    e.detalle
  FROM ejecucion_proceso e
  UNION ALL
  SELECT
    s.id,
    'sesion',
    s.inicio,
    s.usuario,
    s.usuario_nombre,
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    CAST(NULL AS JSON),
    CAST(NULL AS JSON),
    CAST(NULL AS INT64),
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    CAST(NULL AS STRING),
    'Ingreso con cuenta corporativa (Entra ID)'
  FROM sesion_log s`;

/** Escapa `\`, `%` y `_` para usar el texto del usuario dentro de un `LIKE`. */
const escaparLike = (texto: string): string => texto.replace(/[\\%_]/g, '\\$&');

/** Condiciones fijas (nunca texto del usuario en el SQL): los valores viajan como parámetros. */
function condiciones(filtros: ActividadFiltros): { sql: string; params: Record<string, unknown> } {
  const partes: string[] = [];
  const params: Record<string, unknown> = {};
  // `desde`/`hasta` son días de America/Santiago, ambos incluidos.
  if (filtros.desde !== undefined) {
    partes.push(`en >= TIMESTAMP(@desde, '${ZONA_NEGOCIO}')`);
    params['desde'] = filtros.desde;
  }
  if (filtros.hasta !== undefined) {
    partes.push(`en < TIMESTAMP(DATE_ADD(CAST(@hasta AS DATE), INTERVAL 1 DAY), '${ZONA_NEGOCIO}')`);
    params['hasta'] = filtros.hasta;
  }
  if (filtros.tipo !== undefined) {
    partes.push('tipo = @tipo');
    params['tipo'] = filtros.tipo;
  }
  if (filtros.usuario !== undefined && filtros.usuario !== '') {
    partes.push('(usuario = @usuario OR usuarioNombre = @usuario)');
    params['usuario'] = filtros.usuario;
  }
  if (filtros.seccion !== undefined) {
    partes.push('seccion = @seccion');
    params['seccion'] = filtros.seccion;
  }
  const q = filtros.q?.trim().toLowerCase();
  if (q !== undefined && q !== '') {
    partes.push(
      `(LOWER(COALESCE(detalle, '')) LIKE @q OR LOWER(COALESCE(nombre, '')) LIKE @q
        OR LOWER(COALESCE(comentario, '')) LIKE @q OR LOWER(COALESCE(usuario, '')) LIKE @q
        OR LOWER(COALESCE(usuarioNombre, '')) LIKE @q)`,
    );
    params['q'] = `%${escaparLike(q)}%`;
  }
  return { sql: partes.length === 0 ? '' : ` WHERE ${partes.join(' AND ')}`, params };
}

const iso = (valor: string | Date): string => new Date(valor).toISOString();

function aEvento(fila: FilaEvento): Evento {
  return {
    id: fila.id,
    tipo: fila.tipo,
    en: iso(fila.en),
    usuario: fila.usuario,
    usuarioNombre: fila.usuarioNombre,
    seccion: fila.seccion,
    entidadId: fila.entidadId,
    nombre: fila.nombre,
    accion: fila.accion,
    antes: fila.antes ?? null,
    despues: fila.despues ?? null,
    version: fila.version === null || fila.version === undefined ? null : Number(fila.version),
    loteId: fila.loteId,
    comentario: fila.comentario,
    sobrescribio: fila.sobrescribio,
    detalle: fila.detalle,
  };
}

@Injectable()
export class ActividadRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** Una página de eventos (más reciente primero) y el total que cumple los filtros. */
  async listar(filtros: ActividadFiltros): Promise<{ filas: Evento[]; total: number }> {
    const { sql, params } = condiciones(filtros);
    const base = `SELECT * FROM (${SQL_EVENTOS})${sql}`;
    const [conteo, filas] = await Promise.all([
      this.spanner.consultar<{ n: number | string }>(`SELECT COUNT(*) AS n FROM (${base})`, params),
      this.spanner.consultar<FilaEvento>(
        `${base} ORDER BY en DESC, id DESC LIMIT @limite OFFSET @desplazamiento`,
        { ...params, limite: filtros.tamano, desplazamiento: (filtros.pagina - 1) * filtros.tamano },
        { limite: 'int64', desplazamiento: 'int64' },
      ),
    ]);
    return { filas: filas.map(aEvento), total: Number(conteo[0]?.n ?? 0) };
  }
}

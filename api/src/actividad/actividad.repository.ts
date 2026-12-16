import { Injectable } from '@nestjs/common';
import { ZONA_NEGOCIO, type ActividadFiltros, type Evento, type ResultadoEjecucion } from '@originacion/contracts';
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
 *
 * Las variables ya no tienen tabla (V006): sus eventos antiguos toman el nombre del código guardado en
 * `auditoria.antes/despues`, o del id si no lo trae.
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
    IF(a.entidad = 'excepcion_rut', 'Excepción por RUT', COALESCE(f.nombre, p.nombre, u.nombre, JSON_VALUE(a.despues, '$.codigo'), JSON_VALUE(a.antes, '$.codigo'), a.entidad_id)) AS nombre,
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
        CONCAT(COALESCE(f.nombre, p.nombre, u.nombre, JSON_VALUE(a.despues, '$.codigo'), JSON_VALUE(a.antes, '$.codigo'), a.entidad_id), ': conservó su versión sobre la de ', a.sobrescribio)
      WHEN a.seccion = 'proceso' THEN
        CASE a.accion WHEN 'detener' THEN 'Proceso detenido (risk-start)'
                      WHEN 'reactivar' THEN 'Proceso reactivado'
                      ELSE 'Proceso modificado' END
      ELSE CONCAT(COALESCE(f.nombre, p.nombre, u.nombre, JSON_VALUE(a.despues, '$.codigo'), JSON_VALUE(a.antes, '$.codigo'), a.entidad_id), ': ',
        CASE a.accion WHEN 'activar' THEN 'Activada'
                      WHEN 'desactivar' THEN 'Desactivada'
                      WHEN 'crear' THEN 'Creada'
                      WHEN 'eliminar' THEN 'Eliminada'
                      ELSE 'Valor modificado' END)
    END AS detalle
  FROM mantenedor_config.auditoria a
  LEFT JOIN mantenedor_config.filtro f ON a.entidad = 'filtro' AND f.id = a.entidad_id
  LEFT JOIN mantenedor_config.parametro_proceso p ON a.entidad = 'parametro_proceso' AND p.id = a.entidad_id
  LEFT JOIN mantenedor_config.usuario u ON a.entidad = 'usuario' AND u.id = a.entidad_id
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
  FROM mantenedor_config.ejecucion_proceso e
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
  FROM mantenedor_config.sesion_log s`;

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

/** Conteo de eventos de resumen por día de Santiago (`cambio`, `conflicto` y `ejecucion`). */
export type FilaAgregado = {
  tipo: Extract<Evento['tipo'], 'cambio' | 'conflicto' | 'ejecucion'>;
  /** Día `AAAA-MM-DD` de America/Santiago. */
  dia: string;
  usuario: string | null;
  usuarioNombre: string | null;
  seccion: Evento['seccion'];
  /** Solo en ejecuciones. */
  resultado: ResultadoEjecucion | null;
  n: number;
};

/** Una ejecución del proceso (para el resultado por día). */
export interface FilaEjecucion {
  id: string;
  dia: string;
  resultado: ResultadoEjecucion;
  detalle: string | null;
  en: string;
}

/** `[desde, hasta]` como días de Santiago, ambos incluidos, sobre la columna `en` de la unión de eventos. */
const RANGO_DIAS = `en >= TIMESTAMP(@desde, '${ZONA_NEGOCIO}')
      AND en < TIMESTAMP(DATE_ADD(CAST(@hasta AS DATE), INTERVAL 1 DAY), '${ZONA_NEGOCIO}')`;
/** El día de cada evento se toma en la zona de negocio: un 23:30 de Chile no pasa al día siguiente (UTC). */
const DIA_NEGOCIO = `FORMAT_DATE('%F', DATE(en, '${ZONA_NEGOCIO}'))`;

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

  /**
   * Conteos por día, usuario, sección y resultado de los cambios, conflictos y ejecuciones de `[desde, hasta]`.
   * No selecciona `entidadId`: ningún RUT llega al resumen. Más reciente primero (el nombre de cada usuario es el último).
   */
  async agregados(desde: string, hasta: string): Promise<FilaAgregado[]> {
    const filas = await this.spanner.consultar<FilaAgregado & { n: number | string }>(
      `SELECT tipo, ${DIA_NEGOCIO} AS dia, usuario, usuarioNombre, seccion,
              IF(tipo = 'ejecucion', accion, CAST(NULL AS STRING)) AS resultado, COUNT(*) AS n
       FROM (SELECT * FROM (${SQL_EVENTOS}) WHERE tipo IN ('cambio', 'conflicto', 'ejecucion') AND ${RANGO_DIAS})
       GROUP BY tipo, dia, usuario, usuarioNombre, seccion, resultado
       ORDER BY dia DESC, usuarioNombre, usuario, seccion, resultado`,
      { desde, hasta },
    );
    return filas.map((f) => ({ ...f, n: Number(f.n) }));
  }

  /**
   * Nombres de los analistas: usuarios activos más autores distintos de la auditoría (para filtrar la historia de
   * quien ya no está activo). Sin «Sistema» ni nulos; no depende del período. El orden final lo da el service.
   */
  async nombresUsuarios(): Promise<string[]> {
    const filas = await this.spanner.consultar<{ nombre: string }>(
      `SELECT nombre FROM (
         SELECT nombre FROM mantenedor_config.usuario WHERE activo
         UNION DISTINCT
         SELECT usuario_nombre AS nombre FROM mantenedor_config.auditoria WHERE usuario_nombre IS NOT NULL
       ) WHERE nombre != 'Sistema'`,
    );
    return filas.map((f) => f.nombre);
  }

  /** Ejecuciones de `[desde, hasta]`, de la más antigua a la más reciente. */
  async ejecuciones(desde: string, hasta: string): Promise<FilaEjecucion[]> {
    const filas = await this.spanner.consultar<Omit<FilaEjecucion, 'en'> & { en: string | Date }>(
      `SELECT id, ${DIA_NEGOCIO} AS dia, accion AS resultado, detalle, en
       FROM (SELECT * FROM (${SQL_EVENTOS}) WHERE tipo = 'ejecucion' AND ${RANGO_DIAS})
       ORDER BY en, id`,
      { desde, hasta },
    );
    return filas.map((f) => ({ ...f, en: iso(f.en) }));
  }
}

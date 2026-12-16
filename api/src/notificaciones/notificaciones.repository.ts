import { Injectable } from '@nestjs/common';
import { SpannerService, type Fila } from '../spanner/index.js';

export interface FilaLoteNotificacion extends Fila {
  id: string;
  usuario: string;
  usuario_nombre: string;
  rol: string;
  comentario: string | null;
  commit_ts: string | Date;
}

export interface FilaEntradaNotificacion extends Fila {
  entidad: string;
  entidad_id: string;
  seccion: string;
  accion: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  nombre: string | null;
  tipo: string | null;
  definicion: Record<string, unknown> | null;
  codigos: string[] | null;
}

const SQL_LOTE = `
  SELECT id, usuario, usuario_nombre, rol, comentario, commit_ts
  FROM mantenedor_config.lote_cambio
  WHERE id = @loteId`;

// Nombre, tipo y definición vienen del ítem actual (la auditoría solo guarda `data` antes/después).
const SQL_ENTRADAS = `
  SELECT a.entidad, a.entidad_id, a.seccion, a.accion, a.antes, a.despues,
         COALESCE(f.nombre, p.nombre) AS nombre,
         COALESCE(f.tipo, p.tipo) AS tipo,
         IF(f.id IS NOT NULL, f.codigos, p.codigos) AS codigos,
         IF(f.id IS NOT NULL, f.definicion, p.definicion) AS definicion
  FROM mantenedor_config.auditoria AS a
  LEFT JOIN mantenedor_config.filtro AS f ON a.entidad = 'filtro' AND f.id = a.entidad_id
  LEFT JOIN mantenedor_config.parametro_proceso AS p ON a.entidad = 'parametro_proceso' AND p.id = a.entidad_id
  WHERE a.lote_id = @loteId
  ORDER BY a.commit_ts, a.id`;

const SQL_MARCAR = `
  UPDATE mantenedor_config.lote_cambio
  SET notificado_en = CURRENT_TIMESTAMP()
  WHERE id = @loteId AND notificado_en IS NULL`;

/** Lecturas y la única escritura del notificador (`lote_cambio.notificado_en`). SQL siempre con parámetros. */
@Injectable()
export class NotificacionesRepository {
  constructor(private readonly spanner: SpannerService) {}

  async leerLote(loteId: string): Promise<FilaLoteNotificacion | null> {
    const [fila] = await this.spanner.consultar<FilaLoteNotificacion>(SQL_LOTE, { loteId });
    return fila ?? null;
  }

  async leerEntradas(loteId: string): Promise<FilaEntradaNotificacion[]> {
    return this.spanner.consultar<FilaEntradaNotificacion>(SQL_ENTRADAS, { loteId });
  }

  /** Marca el lote como notificado (una sola vez: no pisa una marca anterior). */
  async marcarNotificado(loteId: string): Promise<void> {
    await this.spanner.runInTransaction((tx) => tx.ejecutar(SQL_MARCAR, { loteId }));
  }
}

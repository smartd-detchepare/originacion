import { Injectable } from '@nestjs/common';
import type { Tx } from '../spanner/index.js';

export interface FilaLote {
  id: string;
  configVersion: number;
  usuario: string;
  usuarioNombre: string;
  rol: string;
  comentario: string | null;
  cantidad: number;
}

export interface FilaAuditoria {
  id: string;
  loteId: string;
  entidad: string;
  entidadId: string;
  seccion: string;
  accion: string;
  antes: unknown;
  despues: unknown;
  version: number;
  usuario: string;
  usuarioNombre: string;
  rol: string;
  comentario: string | null;
  sobrescribio: string | null;
}

const SQL_LOTE = `
  INSERT INTO mantenedor_config.lote_cambio
    (id, config_version, usuario, usuario_nombre, rol, comentario, cantidad, notificado_en, commit_ts)
  VALUES
    (@id, @configVersion, @usuario, @usuarioNombre, @rol, @comentario, @cantidad, NULL, PENDING_COMMIT_TIMESTAMP())`;

const SQL_AUDITORIA = `
  INSERT INTO mantenedor_config.auditoria
    (id, lote_id, entidad, entidad_id, seccion, accion, antes, despues, version,
     usuario, usuario_nombre, rol, comentario, sobrescribio, commit_ts)
  VALUES
    (@id, @loteId, @entidad, @entidadId, @seccion, @accion, @antes, @despues, @version,
     @usuario, @usuarioNombre, @rol, @comentario, @sobrescribio, PENDING_COMMIT_TIMESTAMP())`;

/** Escribe `lote_cambio` y `auditoria` siempre dentro de la transacción del llamador. */
@Injectable()
export class AuditoriaRepository {
  async insertarLote(tx: Tx, lote: FilaLote): Promise<void> {
    await tx.ejecutar(SQL_LOTE, { ...lote }, { configVersion: 'int64', cantidad: 'int64', comentario: 'string' });
  }

  async insertarEntrada(tx: Tx, fila: FilaAuditoria): Promise<void> {
    await tx.ejecutar(
      SQL_AUDITORIA,
      { ...fila, antes: json(fila.antes), despues: json(fila.despues) },
      { antes: 'json', despues: 'json', version: 'int64', comentario: 'string', sobrescribio: 'string' },
    );
  }
}

const json = (valor: unknown): string | null => (valor === null || valor === undefined ? null : JSON.stringify(valor));

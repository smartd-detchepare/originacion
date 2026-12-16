import { Injectable } from '@nestjs/common';
import type { Fila, Tx } from '../spanner/index.js';

/** Lo que el repository necesita para leer: la transacción o el cliente de un solo uso. */
export type LectorPresencia = Pick<Tx, 'consultar'>;

/** Fila de `presencia` tal como la devuelve el SELECT (alias en camelCase, TIMESTAMP ya parseado por el cliente). */
export interface FilaPresencia extends Fila {
  usuario: string;
  usuarioNombre: string;
  vistoEn: string | Date;
}

@Injectable()
export class PresenciaRepository {
  /** Crea o actualiza el latido del usuario. `visto_en` lo fija el llamador (reloj inyectable). */
  async latir(tx: Tx, latido: { usuario: string; usuarioNombre: string; vistoEn: Date }): Promise<void> {
    await tx.ejecutar(
      `INSERT OR UPDATE INTO mantenedor_config.presencia (usuario, usuario_nombre, visto_en)
       VALUES (@usuario, @usuarioNombre, @vistoEn)`,
      latido,
    );
  }

  /** Quita al usuario de la lista de conectados (no falla si no estaba). */
  async borrar(tx: Tx, usuario: string): Promise<void> {
    await tx.ejecutar('DELETE FROM mantenedor_config.presencia WHERE usuario = @usuario', { usuario });
  }

  /** Usuarios con latido posterior a `desde`, por nombre. */
  conectados(lector: LectorPresencia, desde: Date): Promise<FilaPresencia[]> {
    return lector.consultar<FilaPresencia>(
      `SELECT usuario, usuario_nombre AS usuarioNombre, visto_en AS vistoEn
       FROM mantenedor_config.presencia
       WHERE visto_en > @desde
       ORDER BY usuario_nombre`,
      { desde },
    );
  }
}

import { Injectable } from '@nestjs/common';
import type { Tx } from '../spanner/index.js';

@Injectable()
export class SesionRepository {
  /** Inserta el inicio de sesión; `inicio` lo fija Spanner al confirmar la transacción. */
  async registrar(tx: Tx, sesion: { id: string; usuario: string; usuarioNombre: string }): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO mantenedor_config.sesion_log (id, usuario, usuario_nombre, inicio)
       VALUES (@id, @usuario, @usuarioNombre, PENDING_COMMIT_TIMESTAMP())`,
      sesion,
    );
  }
}

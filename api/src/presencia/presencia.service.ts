import { Injectable } from '@nestjs/common';
import type { PresenciaRespuesta, Usuario } from '@originacion/contracts';
import { Reloj } from '../common/reloj.js';
import { SpannerService } from '../spanner/index.js';
import { PresenciaRepository } from './presencia.repository.js';

/** Un usuario figura como conectado si su último latido tiene menos de este tiempo. */
export const VENTANA_CONECTADO_MS = 75_000;

@Injectable()
export class PresenciaService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repo: PresenciaRepository,
    private readonly reloj: Reloj,
  ) {}

  /** Latido del usuario autenticado: upsert con `visto_en` tomado del reloj. */
  async latir(usuario: Usuario): Promise<void> {
    const vistoEn = this.reloj.ahora();
    await this.spanner.runInTransaction((tx) =>
      this.repo.latir(tx, { usuario: usuario.correo, usuarioNombre: usuario.nombre, vistoEn }),
    );
  }

  /** Salida del usuario autenticado: lo quita de la lista al instante. */
  async salir(usuario: Usuario): Promise<void> {
    await this.spanner.runInTransaction((tx) => this.repo.borrar(tx, usuario.correo));
  }

  /** Usuarios conectados ahora, según el reloj inyectado. */
  async conectados(): Promise<PresenciaRespuesta> {
    const desde = new Date(this.reloj.ahora().getTime() - VENTANA_CONECTADO_MS);
    const filas = await this.repo.conectados(this.spanner, desde);
    return filas.map((fila) => ({
      usuario: fila.usuario,
      usuarioNombre: fila.usuarioNombre,
      vistoEn: new Date(fila.vistoEn).toISOString(),
    }));
  }
}

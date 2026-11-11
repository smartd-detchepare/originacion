import { Injectable } from '@nestjs/common';
import { lockState, ZONA_NEGOCIO } from '@originacion/contracts';
import { EdicionBloqueadaException } from '../common/errores-dominio.js';
import { Reloj } from '../common/reloj.js';
import type { Tx } from '../spanner/index.js';
import { finBloqueoIso } from './bloqueo.js';
import { ConfiguracionRepository } from './configuracion.repository.js';

/** Bloqueo horario de edición (`p_bloqueo`): lo comparten todos los guardados (configuración, proceso, excepciones). */
@Injectable()
export class BloqueoService {
  constructor(
    private readonly repositorio: ConfiguracionRepository,
    private readonly reloj: Reloj,
  ) {}

  /**
   * Lee `p_bloqueo` dentro de la transacción `tx` y lanza 423 si `ahora` cae en la ventana. Se llama al principio
   * de la transacción de cada guardado: antes de leer o escribir cualquier otra cosa.
   */
  async exigirDesbloqueado(tx: Tx, ahora: Date = this.reloj.ahora()): Promise<void> {
    const bloqueo = lockState(await this.repositorio.leerBloqueo(tx), ahora, ZONA_NEGOCIO);
    if (bloqueo.locked) {
      throw new EdicionBloqueadaException({
        desde: bloqueo.a,
        hasta: bloqueo.b,
        hastaIso: finBloqueoIso(ahora, bloqueo.b, ZONA_NEGOCIO),
      });
    }
  }
}

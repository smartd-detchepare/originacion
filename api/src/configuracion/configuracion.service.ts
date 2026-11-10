import { Injectable } from '@nestjs/common';
import type { ConfiguracionRespuesta } from '@originacion/contracts';
import { Reloj } from '../common/reloj.js';
import { ConfiguracionRepository } from './configuracion.repository.js';

@Injectable()
export class ConfiguracionService {
  constructor(
    private readonly repositorio: ConfiguracionRepository,
    private readonly reloj: Reloj,
  ) {}

  /** Todos los ítems con la versión global y la hora del servidor. */
  async obtener(): Promise<ConfiguracionRespuesta> {
    // La versión se lee antes que los ítems: si alguien guarda entremedio, el cliente verá ítems más nuevos que
    // `configVersion` y el sondeo (`desde`) solo se los reenviará; al revés se perdería ese cambio.
    const configVersion = await this.repositorio.leerVersion();
    const items = await this.repositorio.leerItems();
    return { items, configVersion, ahora: this.reloj.ahora().toISOString() };
  }
}

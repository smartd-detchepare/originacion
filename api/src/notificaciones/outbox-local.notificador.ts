import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Logger } from '@nestjs/common';
import { Notificador } from './notificador.js';
import { TarjetaLoteService } from './tarjeta-lote.service.js';

/**
 * Con `TEAMS_WEBHOOK_URL` vacío: en vez de llamar a Teams, agrega una línea JSON por tarjeta al archivo `ruta`
 * (por defecto `api/tmp/teams-outbox.jsonl`) para revisarla en local. No marca `notificado_en`: nada llegó a Teams.
 */
export class OutboxLocalNotificador extends Notificador {
  private readonly logger = new Logger(OutboxLocalNotificador.name);

  constructor(
    private readonly tarjetas: TarjetaLoteService,
    private readonly ruta: string,
    private readonly urlBase: string,
    private readonly ahora: () => Date = () => new Date(),
  ) {
    super();
  }

  /** Nunca lanza ni rechaza. */
  async notificarLote(loteId: string): Promise<void> {
    try {
      const mensaje = await this.tarjetas.armar(loteId, this.urlBase);
      if (mensaje === null) {
        this.logger.error(`Outbox del lote ${loteId} omitido: el lote no existe`);
        return;
      }
      await mkdir(dirname(this.ruta), { recursive: true });
      // JSON.stringify no emite saltos de línea: una tarjeta = una línea.
      await appendFile(this.ruta, JSON.stringify({ loteId, en: this.ahora().toISOString(), mensaje }) + '\n', 'utf8');
    } catch (error) {
      this.logger.error(
        `No se pudo escribir el outbox del lote ${loteId} (${error instanceof Error ? error.name : 'error'})`,
      );
    }
  }
}

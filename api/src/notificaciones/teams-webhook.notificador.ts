import { Logger } from '@nestjs/common';
import { Notificador } from './notificador.js';
import { NotificacionesRepository } from './notificaciones.repository.js';
import { TarjetaLoteService } from './tarjeta-lote.service.js';

export interface OpcionesReintento {
  /** Intentos totales de envío (el primero más los reintentos). */
  intentos: number;
  /** Espera antes del reintento n: `esperaBaseMs * 2^(n-1)`. */
  esperaBaseMs: number;
  /** Tiempo máximo de cada POST. */
  timeoutMs: number;
  /** Espera inyectable: las pruebas la reemplazan para no esperar de verdad. */
  dormir: (ms: number) => Promise<void>;
}

export const REINTENTOS_POR_DEFECTO: OpcionesReintento = {
  intentos: 3,
  esperaBaseMs: 1000,
  timeoutMs: 10_000,
  dormir: (ms) => new Promise((resolver) => setTimeout(resolver, ms)),
};

/** Qué falló, sin datos sensibles: el código HTTP o el tipo de error (nunca la URL del webhook ni el cuerpo). */
function motivo(error: unknown): string {
  if (error instanceof ErrorHttp) return `HTTP ${error.estado}`;
  return error instanceof Error ? error.name : 'error desconocido';
}

class ErrorHttp extends Error {
  constructor(readonly estado: number) {
    super(`HTTP ${estado}`);
    this.name = 'ErrorHttp';
  }
}

/** Envía la tarjeta al webhook de Teams con `fetch`; marca `lote_cambio.notificado_en` cuando Teams la acepta. */
export class TeamsWebhookNotificador extends Notificador {
  private readonly logger = new Logger(TeamsWebhookNotificador.name);

  constructor(
    private readonly tarjetas: TarjetaLoteService,
    private readonly repositorio: NotificacionesRepository,
    private readonly webhookUrl: string,
    private readonly urlBase: string,
    private readonly reintentos: OpcionesReintento = REINTENTOS_POR_DEFECTO,
  ) {
    super();
  }

  /** Nunca lanza ni rechaza. Si todos los intentos fallan, deja un log de error con el `loteId` y nada más. */
  async notificarLote(loteId: string): Promise<void> {
    try {
      const mensaje = await this.tarjetas.armar(loteId, this.urlBase);
      if (mensaje === null) {
        this.logger.error(`Notificación del lote ${loteId} omitida: el lote no existe`);
        return;
      }
      const cuerpo = JSON.stringify(mensaje);
      let ultimo: unknown;
      for (let intento = 1; intento <= this.reintentos.intentos; intento++) {
        if (intento > 1) await this.reintentos.dormir(this.reintentos.esperaBaseMs * 2 ** (intento - 2));
        try {
          await this.enviar(cuerpo);
          await this.marcar(loteId);
          return;
        } catch (error) {
          ultimo = error;
        }
      }
      this.logger.error(
        `No se pudo notificar el lote ${loteId} a Teams tras ${this.reintentos.intentos} intentos (${motivo(ultimo)})`,
      );
    } catch (error) {
      this.logger.error(`No se pudo notificar el lote ${loteId} a Teams (${motivo(error)})`);
    }
  }

  private async enviar(cuerpo: string): Promise<void> {
    const respuesta = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: cuerpo,
      signal: AbortSignal.timeout(this.reintentos.timeoutMs),
    });
    // Se libera la conexión sin leer el cuerpo de la respuesta.
    await respuesta.body?.cancel().catch(() => undefined);
    if (!respuesta.ok) throw new ErrorHttp(respuesta.status);
  }

  /** Teams ya aceptó la tarjeta: si no se puede marcar, se registra pero no se vuelve a enviar. */
  private async marcar(loteId: string): Promise<void> {
    try {
      await this.repositorio.marcarNotificado(loteId);
    } catch (error) {
      this.logger.error(`El lote ${loteId} se notificó pero no se pudo marcar notificado_en (${motivo(error)})`);
    }
  }
}

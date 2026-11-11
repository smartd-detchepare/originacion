import { fileURLToPath } from 'node:url';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfigService } from '../config/app-config.module.js';
import { Reloj } from '../common/reloj.js';
import { Notificador } from './notificador.js';
import { NotificacionesRepository } from './notificaciones.repository.js';
import { OutboxLocalNotificador } from './outbox-local.notificador.js';
import { TarjetaLoteService } from './tarjeta-lote.service.js';
import { TeamsWebhookNotificador } from './teams-webhook.notificador.js';

/** Front local por defecto (`npm run dev`) cuando `WEB_URL_BASE` está vacía. */
export const URL_BASE_LOCAL = 'http://localhost:4200';

/** Outbox local: `api/tmp/teams-outbox.jsonl` (en `.gitignore`), tanto desde `src/` como desde `dist/`, sin depender del cwd. */
export const RUTA_OUTBOX = fileURLToPath(new URL('../../tmp/teams-outbox.jsonl', import.meta.url));

/**
 * `TEAMS_WEBHOOK_URL` con valor → `TeamsWebhookNotificador`; vacía → `OutboxLocalNotificador`.
 * Los módulos que guardan lotes inyectan `Notificador` y llaman `void notificador.notificarLote(loteId)` tras el commit.
 */
@Module({
  providers: [
    NotificacionesRepository,
    TarjetaLoteService,
    {
      provide: Notificador,
      inject: [ConfigService, TarjetaLoteService, NotificacionesRepository, Reloj],
      useFactory: (
        config: AppConfigService,
        tarjetas: TarjetaLoteService,
        repositorio: NotificacionesRepository,
        reloj: Reloj,
      ): Notificador => {
        const webhook = config.get('TEAMS_WEBHOOK_URL', { infer: true });
        const urlBase = config.get('WEB_URL_BASE', { infer: true }) || URL_BASE_LOCAL;
        return webhook === ''
          ? new OutboxLocalNotificador(tarjetas, RUTA_OUTBOX, urlBase, () => reloj.ahora())
          : new TeamsWebhookNotificador(tarjetas, repositorio, webhook, urlBase);
      },
    },
  ],
  exports: [Notificador],
})
export class NotificacionesModule {}

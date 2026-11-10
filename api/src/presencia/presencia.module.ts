import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfigService } from '../config/app-config.module.js';
import { Reloj, RelojSistema, resolverFakeNow } from '../common/reloj.js';
import { PresenciaController } from './presencia.controller.js';
import { PresenciaRepository } from './presencia.repository.js';
import { PresenciaService } from './presencia.service.js';

@Module({
  controllers: [PresenciaController],
  providers: [
    PresenciaService,
    PresenciaRepository,
    {
      provide: Reloj,
      inject: [ConfigService],
      // `FAKE_NOW` solo se respeta con NODE_ENV=development (ver `resolverFakeNow`).
      useFactory: (config: AppConfigService) =>
        new RelojSistema(resolverFakeNow(config.get('NODE_ENV'), config.get('FAKE_NOW'))),
    },
  ],
})
export class PresenciaModule {}

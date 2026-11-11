import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditoriaModule } from '../auditoria/auditoria.module.js';
import type { AppConfigService } from '../config/app-config.module.js';
import { Reloj, RelojSistema, resolverFakeNow } from '../common/reloj.js';
import { BloqueoService } from './bloqueo.service.js';
import { CambiosService } from './cambios.service.js';
import { ConfiguracionController } from './configuracion.controller.js';
import { ConfiguracionRepository } from './configuracion.repository.js';
import { ConfiguracionService } from './configuracion.service.js';

@Module({
  imports: [AuditoriaModule],
  controllers: [ConfiguracionController],
  providers: [
    ConfiguracionService,
    CambiosService,
    BloqueoService,
    ConfiguracionRepository,
    {
      provide: Reloj,
      inject: [ConfigService],
      // `FAKE_NOW` solo se respeta con NODE_ENV=development (ver `resolverFakeNow`).
      useFactory: (config: AppConfigService) =>
        new RelojSistema(resolverFakeNow(config.get('NODE_ENV'), config.get('FAKE_NOW'))),
    },
  ],
  // El reloj y el bloqueo horario se comparten con los demás módulos que escriben (excepciones).
  exports: [ConfiguracionRepository, BloqueoService, Reloj],
})
export class ConfiguracionModule {}

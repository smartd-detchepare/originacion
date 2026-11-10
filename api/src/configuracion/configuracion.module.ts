import { Module } from '@nestjs/common';
import { Reloj, RelojSistema } from '../common/reloj.js';
import { ConfiguracionController } from './configuracion.controller.js';
import { ConfiguracionRepository } from './configuracion.repository.js';
import { ConfiguracionService } from './configuracion.service.js';

@Module({
  controllers: [ConfiguracionController],
  providers: [ConfiguracionService, ConfiguracionRepository, { provide: Reloj, useClass: RelojSistema }],
  exports: [ConfiguracionRepository],
})
export class ConfiguracionModule {}

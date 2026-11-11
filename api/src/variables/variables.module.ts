import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module.js';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { VariablesController } from './variables.controller.js';
import { VariablesRepository } from './variables.repository.js';
import { VariablesService } from './variables.service.js';

@Module({
  imports: [AuditoriaModule, ConfiguracionModule],
  controllers: [VariablesController],
  providers: [VariablesService, VariablesRepository],
})
export class VariablesModule {}

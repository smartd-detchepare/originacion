import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module.js';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { ExcepcionesController } from './excepciones.controller.js';
import { ExcepcionesRepository } from './excepciones.repository.js';
import { ExcepcionesService } from './excepciones.service.js';
import { FeatureExcepcionesGuard } from './feature-excepciones.guard.js';

@Module({
  imports: [AuditoriaModule, ConfiguracionModule, NotificacionesModule],
  controllers: [ExcepcionesController],
  providers: [ExcepcionesService, ExcepcionesRepository, FeatureExcepcionesGuard],
})
export class ExcepcionesModule {}

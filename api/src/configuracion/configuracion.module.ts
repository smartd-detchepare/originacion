import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module.js';
import { PublicacionModule } from '../publicacion/publicacion.module.js';
import { NotificacionesModule } from '../notificaciones/notificaciones.module.js';
import { BloqueoService } from './bloqueo.service.js';
import { CambiosService } from './cambios.service.js';
import { ConfiguracionController } from './configuracion.controller.js';
import { ConfiguracionRepository } from './configuracion.repository.js';
import { ConfiguracionService } from './configuracion.service.js';

@Module({
  imports: [AuditoriaModule, NotificacionesModule, PublicacionModule],
  controllers: [ConfiguracionController],
  providers: [ConfiguracionService, CambiosService, BloqueoService, ConfiguracionRepository],
  // El bloqueo horario se comparte con los demás módulos que escriben (excepciones); el reloj es global.
  exports: [ConfiguracionRepository, BloqueoService],
})
export class ConfiguracionModule {}

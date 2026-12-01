import { Module } from '@nestjs/common';
import { ActividadModule } from './actividad/actividad.module.js';
import { AuthModule } from './auth/index.js';
import { RelojModule } from './common/reloj.module.js';
import { ConfigRuntimeController } from './config/config-runtime.controller.js';
import { AppConfigModule } from './config/app-config.module.js';
import { ConfiguracionModule } from './configuracion/configuracion.module.js';
import { ExcepcionesModule } from './excepciones/excepciones.module.js';
import { HealthModule } from './health/health.module.js';
import { NotificacionesModule } from './notificaciones/notificaciones.module.js';
import { PublicacionConsultaModule } from './publicacion/publicacion-consulta.module.js';
import { PresenciaModule } from './presencia/presencia.module.js';
import { SpannerModule } from './spanner/index.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';
import { VariablesModule } from './variables/variables.module.js';

@Module({
  imports: [
    AppConfigModule,
    RelojModule,
    SpannerModule,
    AuthModule,
    HealthModule,
    ConfiguracionModule,
    ExcepcionesModule,
    PresenciaModule,
    PublicacionConsultaModule,
    ActividadModule,
    NotificacionesModule,
    VariablesModule,
    UsuariosModule,
  ],
  controllers: [ConfigRuntimeController],
})
export class AppModule {}

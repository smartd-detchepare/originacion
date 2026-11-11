import { Module } from '@nestjs/common';
import { AuthModule } from './auth/index.js';
import { ConfigRuntimeController } from './config/config-runtime.controller.js';
import { AppConfigModule } from './config/app-config.module.js';
import { ConfiguracionModule } from './configuracion/configuracion.module.js';
import { ExcepcionesModule } from './excepciones/excepciones.module.js';
import { HealthModule } from './health/health.module.js';
import { PresenciaModule } from './presencia/presencia.module.js';
import { SpannerModule } from './spanner/index.js';

@Module({
  imports: [
    AppConfigModule,
    SpannerModule,
    AuthModule,
    HealthModule,
    ConfiguracionModule,
    ExcepcionesModule,
    PresenciaModule,
  ],
  controllers: [ConfigRuntimeController],
})
export class AppModule {}

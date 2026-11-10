import { Module } from '@nestjs/common';
import { AuthModule } from './auth/index.js';
import { ConfigRuntimeController } from './config/config-runtime.controller.js';
import { AppConfigModule } from './config/app-config.module.js';
import { ConfiguracionModule } from './configuracion/configuracion.module.js';
import { HealthModule } from './health/health.module.js';
import { SpannerModule } from './spanner/index.js';

@Module({
  imports: [AppConfigModule, SpannerModule, AuthModule, HealthModule, ConfiguracionModule],
  controllers: [ConfigRuntimeController],
})
export class AppModule {}

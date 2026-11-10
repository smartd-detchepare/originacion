import { Module } from '@nestjs/common';
import { ConfigRuntimeController } from './config/config-runtime.controller.js';
import { AppConfigModule } from './config/app-config.module.js';
import { HealthModule } from './health/health.module.js';
import { SpannerModule } from './spanner/index.js';

@Module({
  imports: [AppConfigModule, SpannerModule, HealthModule],
  controllers: [ConfigRuntimeController],
})
export class AppModule {}

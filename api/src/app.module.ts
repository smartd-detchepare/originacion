import { Module } from '@nestjs/common';
import { ConfigRuntimeController } from './config/config-runtime.controller.js';
import { AppConfigModule } from './config/app-config.module.js';
import { HealthModule } from './health/health.module.js';

@Module({
  imports: [AppConfigModule, HealthModule],
  controllers: [ConfigRuntimeController],
})
export class AppModule {}

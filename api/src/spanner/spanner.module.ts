import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SPANNER_CONFIG, spannerConfigDesdeEnv } from './spanner.config.js';
import { SpannerService } from './spanner.service.js';

/** Provee `SpannerService` a toda la app. En local respeta `SPANNER_EMULATOR_HOST`. */
@Global()
@Module({
  providers: [{ provide: SPANNER_CONFIG, inject: [ConfigService], useFactory: spannerConfigDesdeEnv }, SpannerService],
  exports: [SpannerService],
})
export class SpannerModule {}

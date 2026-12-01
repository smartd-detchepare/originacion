import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { PUBLICACION_SCHEMA, PublicacionRepository } from './publicacion.repository.js';
import { PublicacionService } from './publicacion.service.js';

@Module({
  providers: [
    {
      provide: PUBLICACION_SCHEMA,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => config.get('PUBLICACION_SCHEMA', { infer: true }),
    },
    PublicacionRepository,
    PublicacionService,
  ],
  exports: [PublicacionService, PublicacionRepository],
})
export class PublicacionModule {}

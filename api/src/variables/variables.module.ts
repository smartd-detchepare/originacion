import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { PUBLICACION_SCHEMA } from '../publicacion/publicacion.repository.js';
import { VariablesController } from './variables.controller.js';
import { VariablesRepository } from './variables.repository.js';
import { VariablesService } from './variables.service.js';

@Module({
  controllers: [VariablesController],
  providers: [
    {
      provide: PUBLICACION_SCHEMA,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => config.get('PUBLICACION_SCHEMA', { infer: true }),
    },
    VariablesService,
    VariablesRepository,
  ],
})
export class VariablesModule {}

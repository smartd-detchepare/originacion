import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configurarApp } from './app.setup.js';
import type { Env } from './config/env.schema.js';
import { servirWeb } from './web-estatica.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new ConsoleLogger({ json: true, colors: false }), // Cloud Logging
  });
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  configurarApp(app, {
    produccion: config.get('NODE_ENV', { infer: true }) === 'production',
    entra: config.get('AUTH_MODE', { infer: true }) === 'entra',
  });
  servirWeb(app); // imagen única: build de Angular en `dist/public` (no hace nada si no existe)
  app.enableShutdownHooks(); // cierra el cliente de Spanner al apagar
  await app.listen(config.get('PORT', { infer: true }));
}

void bootstrap();

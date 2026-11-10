import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validarEnv, type Env } from './env.schema.js';

/** Servicio de configuración tipado con las variables ya validadas. */
export type AppConfigService = ConfigService<Env, true>;

/** Lee `.env` (api/ o raíz del repo) y el entorno del proceso; valida con Zod al arrancar. */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Fuera de producción cae a `.env.example` para que `npm run dev` funcione sin copiar el `.env`.
      envFilePath:
        process.env['NODE_ENV'] === 'production'
          ? ['.env', '../.env']
          : ['.env', '../.env', '.env.example', '../.env.example'],
      validate: validarEnv,
    }),
  ],
})
export class AppConfigModule {}

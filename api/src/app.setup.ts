import type { INestApplication } from '@nestjs/common';
import { ErrorFilter } from './common/error.filter.js';
import { ZodValidationPipe } from './common/zod/index.js';
import { configurarSeguridad, type OpcionesSeguridad } from './seguridad.js';

/**
 * Configuración HTTP común a `main.ts` y a las pruebas: cabeceras de seguridad (`helmet`, primero para que cubra
 * API, estáticos y fallback SPA), prefijo, pipe de Zod y filtro de errores. No hay CORS: web y API comparten dominio.
 * `seguridad` por defecto es el modo desarrollo/local; `main.ts` lo deriva de `NODE_ENV` y `AUTH_MODE`.
 */
export function configurarApp(
  app: INestApplication,
  seguridad: OpcionesSeguridad = { produccion: false, entra: false },
): void {
  configurarSeguridad(app, seguridad);
  app.setGlobalPrefix('api/v1', { exclude: ['config.json'] });
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalFilters(new ErrorFilter());
}

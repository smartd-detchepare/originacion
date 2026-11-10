import type { INestApplication } from '@nestjs/common';
import { ErrorFilter } from './common/error.filter.js';
import { ZodValidationPipe } from './common/zod/index.js';

/** Configuración HTTP común a `main.ts` y a las pruebas: prefijo, pipe de Zod y filtro de errores. */
export function configurarApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1', { exclude: ['config.json'] });
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalFilters(new ErrorFilter());
}

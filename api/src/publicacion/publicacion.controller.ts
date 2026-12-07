import { Controller, Get } from '@nestjs/common';
import type { SinTraduccionRespuesta, WhereRespuesta } from '@originacion/contracts';
import { ROLES_TODOS, Roles } from '../auth/index.js';
import { SinTraduccionService } from './sin-traduccion.service.js';
import { WhereService } from './where.service.js';

@Controller('publicacion')
export class PublicacionController {
  constructor(
    private readonly sinTraduccion: SinTraduccionService,
    private readonly where: WhereService,
  ) {}

  /** Restricciones que se publican sin condiciones: el proceso no las aplica. Todos los roles. */
  @Roles(...ROLES_TODOS)
  @Get('sin-traduccion')
  sinTraduccionIds(): Promise<SinTraduccionRespuesta> {
    return this.sinTraduccion.obtener();
  }

  /** El WHERE de los tablones con la última configuración publicada. Solo Admin. */
  @Roles('Admin')
  @Get('where')
  whereTablones(): Promise<WhereRespuesta> {
    return this.where.obtener();
  }
}

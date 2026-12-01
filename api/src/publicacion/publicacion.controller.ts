import { Controller, Get } from '@nestjs/common';
import type { SinTraduccionRespuesta } from '@originacion/contracts';
import { ROLES_TODOS, Roles } from '../auth/index.js';
import { SinTraduccionService } from './sin-traduccion.service.js';

@Controller('publicacion')
export class PublicacionController {
  constructor(private readonly sinTraduccion: SinTraduccionService) {}

  /** Restricciones que se publican sin condiciones: el proceso no las aplica. Todos los roles. */
  @Roles(...ROLES_TODOS)
  @Get('sin-traduccion')
  sinTraduccionIds(): Promise<SinTraduccionRespuesta> {
    return this.sinTraduccion.obtener();
  }
}

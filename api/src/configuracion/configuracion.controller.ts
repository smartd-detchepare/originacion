import { Controller, Get } from '@nestjs/common';
import type { ConfiguracionRespuesta } from '@originacion/contracts';
import { ROLES_TODOS, Roles } from '../auth/index.js';
import { ConfiguracionService } from './configuracion.service.js';

@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly configuracion: ConfiguracionService) {}

  @Roles(...ROLES_TODOS)
  @Get()
  obtener(): Promise<ConfiguracionRespuesta> {
    return this.configuracion.obtener();
  }
}

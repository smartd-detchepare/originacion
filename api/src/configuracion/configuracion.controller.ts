import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  GuardarCambiosSchema,
  type ConfiguracionRespuesta,
  type GuardarCambiosRespuesta,
  type Usuario as UsuarioAutenticado,
} from '@originacion/contracts';
import { ROLES_TODOS, Roles, Usuario } from '../auth/index.js';
import { createZodDto } from '../common/zod/index.js';
import { CambiosService } from './cambios.service.js';
import { ConfiguracionService } from './configuracion.service.js';

class GuardarCambiosDto extends createZodDto(GuardarCambiosSchema) {}

@Controller('configuracion')
export class ConfiguracionController {
  constructor(
    private readonly configuracion: ConfiguracionService,
    private readonly cambios: CambiosService,
  ) {}

  @Roles(...ROLES_TODOS)
  @Get()
  obtener(): Promise<ConfiguracionRespuesta> {
    return this.configuracion.obtener();
  }

  /** Guarda un lote de cambios (todo o nada). Editor y Admin; el Lector recibe 403. */
  @Roles('Editor', 'Admin')
  @Post('cambios')
  @HttpCode(200)
  guardar(@Usuario() usuario: UsuarioAutenticado, @Body() cuerpo: GuardarCambiosDto): Promise<GuardarCambiosRespuesta> {
    return this.cambios.guardar(usuario, cuerpo);
  }
}

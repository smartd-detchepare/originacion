import { Controller, Delete, Get, HttpCode, Put } from '@nestjs/common';
import type { PresenciaRespuesta, Usuario as UsuarioAutenticado } from '@originacion/contracts';
import { ROLES_TODOS, Roles, Usuario } from '../auth/index.js';
import { PresenciaService } from './presencia.service.js';

@Controller('presencia')
export class PresenciaController {
  constructor(private readonly presencia: PresenciaService) {}

  /** Latido: el usuario del token queda conectado. Todos los roles. */
  @Put()
  @HttpCode(204)
  @Roles(...ROLES_TODOS)
  latir(@Usuario() usuario: UsuarioAutenticado): Promise<void> {
    return this.presencia.latir(usuario);
  }

  /** Salida: el usuario del token deja de figurar como conectado. */
  @Delete()
  @HttpCode(204)
  @Roles(...ROLES_TODOS)
  salir(@Usuario() usuario: UsuarioAutenticado): Promise<void> {
    return this.presencia.salir(usuario);
  }

  /** Usuarios con latido en los últimos 75 s. */
  @Get()
  @Roles(...ROLES_TODOS)
  conectados(): Promise<PresenciaRespuesta> {
    return this.presencia.conectados();
  }
}

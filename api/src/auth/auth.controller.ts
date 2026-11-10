import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { Usuario as UsuarioAutenticado } from '@originacion/contracts';
import { Roles, Usuario } from './decoradores.js';
import { SesionService } from './sesion.service.js';
import { ROLES_TODOS } from './usuario.js';

@Controller()
export class AuthController {
  constructor(private readonly sesiones: SesionService) {}

  /** `GET /me`: el usuario del token (el rol sale del token, nunca de la petición). */
  @Get('me')
  @Roles(...ROLES_TODOS)
  me(@Usuario() usuario: UsuarioAutenticado): UsuarioAutenticado {
    return usuario;
  }

  /** `POST /sesion`: registra el inicio de sesión en `sesion_log`. */
  @Post('sesion')
  @HttpCode(204)
  @Roles(...ROLES_TODOS)
  async sesion(@Usuario() usuario: UsuarioAutenticado): Promise<void> {
    await this.sesiones.registrar(usuario);
  }
}

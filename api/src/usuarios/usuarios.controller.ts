import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import {
  CrearUsuarioSchema,
  EditarUsuarioSchema,
  type Usuario as UsuarioAutenticado,
  type UsuarioEscrituraRespuesta,
  type UsuariosRespuesta,
} from '@originacion/contracts';
import { DevTokenHabilitadoGuard } from '../auth/dev-token.guard.js';
import { Roles, Usuario } from '../auth/index.js';
import { createZodDto } from '../common/zod/index.js';
import { UsuariosService } from './usuarios.service.js';

class CrearUsuarioDto extends createZodDto(CrearUsuarioSchema) {}
class EditarUsuarioDto extends createZodDto(EditarUsuarioSchema) {}

/**
 * Usuarios del login simulado: solo Admin (Editor y Lector reciben 403) y solo con `AUTH_MODE=local` fuera de
 * producción (404 si no; el middleware del módulo ya lo corta antes de autenticar y el guard lo repite).
 */
@Controller('usuarios')
@Roles('Admin')
@UseGuards(DevTokenHabilitadoGuard)
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  listar(): Promise<UsuariosRespuesta> {
    return this.usuarios.listar();
  }

  @Post()
  crear(@Usuario() usuario: UsuarioAutenticado, @Body() cuerpo: CrearUsuarioDto): Promise<UsuarioEscrituraRespuesta> {
    return this.usuarios.crear(usuario, cuerpo);
  }

  @Patch(':id')
  editar(
    @Usuario() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cuerpo: EditarUsuarioDto,
  ): Promise<UsuarioEscrituraRespuesta> {
    return this.usuarios.editar(usuario, id, cuerpo);
  }
}

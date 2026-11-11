import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import {
  ExcepcionesQuerySchema,
  GuardarExcepcionesSchema,
  type ExcepcionesRespuesta,
  type GuardarExcepcionesRespuesta,
  type Usuario as UsuarioAutenticado,
} from '@originacion/contracts';
import { ROLES_TODOS, Roles, Usuario } from '../auth/index.js';
import { createZodDto } from '../common/zod/index.js';
import { ExcepcionesService } from './excepciones.service.js';
import { FeatureExcepcionesGuard } from './feature-excepciones.guard.js';

class ExcepcionesQueryDto extends createZodDto(ExcepcionesQuerySchema) {}
class GuardarExcepcionesDto extends createZodDto(GuardarExcepcionesSchema) {}

@Controller('excepciones')
@UseGuards(FeatureExcepcionesGuard)
export class ExcepcionesController {
  constructor(private readonly excepciones: ExcepcionesService) {}

  /** Lista de RUT con su estado vigente/vencida (todos los roles). */
  @Roles(...ROLES_TODOS)
  @Get()
  listar(@Query() consulta: ExcepcionesQueryDto): Promise<ExcepcionesRespuesta> {
    return this.excepciones.listar(consulta);
  }

  /** Agregar, editar y quitar RUT en una transacción. Editor y Admin; el Lector recibe 403. */
  @Roles('Editor', 'Admin')
  @Post('cambios')
  @HttpCode(200)
  guardar(
    @Usuario() usuario: UsuarioAutenticado,
    @Body() cuerpo: GuardarExcepcionesDto,
  ): Promise<GuardarExcepcionesRespuesta> {
    return this.excepciones.guardar(usuario, cuerpo);
  }
}

import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  CrearVariableSchema,
  EditarVariableSchema,
  EliminarVariableQuerySchema,
  VariablesQuerySchema,
  type Usuario as UsuarioAutenticado,
  type VariableEliminadaRespuesta,
  type VariableEscrituraRespuesta,
  type VariablesRespuesta,
} from '@originacion/contracts';
import { Roles, Usuario } from '../auth/index.js';
import { createZodDto } from '../common/zod/index.js';
import { VariablesService } from './variables.service.js';

class VariablesQueryDto extends createZodDto(VariablesQuerySchema) {}
class CrearVariableDto extends createZodDto(CrearVariableSchema) {}
class EditarVariableDto extends createZodDto(EditarVariableSchema) {}
class EliminarVariableQueryDto extends createZodDto(EliminarVariableQuerySchema) {}

/** Catálogo de variables: todos los verbos son solo del rol Admin (Editor y Lector reciben 403). */
@Controller('variables')
@Roles('Admin')
export class VariablesController {
  constructor(private readonly variables: VariablesService) {}

  @Get()
  listar(@Query() consulta: VariablesQueryDto): Promise<VariablesRespuesta> {
    return this.variables.listar(consulta);
  }

  @Post()
  crear(@Usuario() usuario: UsuarioAutenticado, @Body() cuerpo: CrearVariableDto): Promise<VariableEscrituraRespuesta> {
    return this.variables.crear(usuario, cuerpo);
  }

  @Patch(':id')
  editar(
    @Usuario() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cuerpo: EditarVariableDto,
  ): Promise<VariableEscrituraRespuesta> {
    return this.variables.editar(usuario, id, cuerpo);
  }

  @Delete(':id')
  @HttpCode(200)
  eliminar(
    @Usuario() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Query() consulta: EliminarVariableQueryDto,
  ): Promise<VariableEliminadaRespuesta> {
    return this.variables.eliminar(usuario, id, consulta);
  }
}

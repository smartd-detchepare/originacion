import { Controller, Get, Query } from '@nestjs/common';
import {
  VariablesQuerySchema,
  type DescripcionesColumnasRespuesta,
  type VariablesRespuesta,
} from '@originacion/contracts';
import { ROLES_TODOS, Roles } from '../auth/index.js';
import { createZodDto } from '../common/zod/index.js';
import { VariablesService } from './variables.service.js';

class VariablesQueryDto extends createZodDto(VariablesQuerySchema) {}

/** Catálogo de variables (solo lectura): la metadata de los tablones. Solo el rol Admin (Editor y Lector reciben 403). */
@Controller('variables')
@Roles('Admin')
export class VariablesController {
  constructor(private readonly variables: VariablesService) {}

  @Get()
  listar(@Query() consulta: VariablesQueryDto): Promise<VariablesRespuesta> {
    return this.variables.listar(consulta);
  }

  /** Descripción de las columnas de las restricciones, para el modal de columnas: lo usan Editor y Admin (el decorador del método reemplaza al de la clase). */
  @Get('descripciones')
  @Roles(...ROLES_TODOS)
  descripciones(): Promise<DescripcionesColumnasRespuesta> {
    return this.variables.descripciones();
  }
}

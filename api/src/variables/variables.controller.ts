import { Controller, Get, Query } from '@nestjs/common';
import { VariablesQuerySchema, type VariablesRespuesta } from '@originacion/contracts';
import { Roles } from '../auth/index.js';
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
}

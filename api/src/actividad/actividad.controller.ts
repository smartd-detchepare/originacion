import { Controller, Get, Query } from '@nestjs/common';
import { ActividadFiltrosSchema, type ActividadRespuesta } from '@originacion/contracts';
import { ROLES_TODOS, Roles } from '../auth/index.js';
import { createZodDto } from '../common/zod/index.js';
import { ActividadService } from './actividad.service.js';

class ActividadFiltrosDto extends createZodDto(ActividadFiltrosSchema) {}

@Controller('actividad')
export class ActividadController {
  constructor(private readonly actividad: ActividadService) {}

  /** Eventos unificados (cambio, conflicto, proceso, ejecución, sesión), más reciente primero. Todos los roles. */
  @Roles(...ROLES_TODOS)
  @Get()
  listar(@Query() filtros: ActividadFiltrosDto): Promise<ActividadRespuesta> {
    return this.actividad.listar(filtros);
  }
}

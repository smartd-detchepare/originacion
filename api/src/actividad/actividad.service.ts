import { Injectable } from '@nestjs/common';
import type { ActividadFiltros, ActividadRespuesta } from '@originacion/contracts';
import { ActividadRepository } from './actividad.repository.js';

@Injectable()
export class ActividadService {
  constructor(private readonly repo: ActividadRepository) {}

  async listar(filtros: ActividadFiltros): Promise<ActividadRespuesta> {
    const { filas, total } = await this.repo.listar(filtros);
    return { items: filas, total, pagina: filtros.pagina, tamano: filtros.tamano };
  }
}

import { Injectable } from '@nestjs/common';
import type { VariablesQuery, VariablesRespuesta } from '@originacion/contracts';
import { VariablesRepository } from './variables.repository.js';

/** Catálogo de variables: solo lectura de la metadata de los tablones (doc 17). No escribe ni audita. */
@Injectable()
export class VariablesService {
  constructor(private readonly repositorio: VariablesRepository) {}

  /** `GET /variables`: las columnas filtradas, su total y el conteo por tablón de toda la metadata. */
  async listar(consulta: VariablesQuery): Promise<VariablesRespuesta> {
    const texto = consulta.q?.toLowerCase();
    const { items, tablas } = await this.repositorio.listar({
      ...(consulta.tabla !== undefined ? { tabla: consulta.tabla } : {}),
      ...(consulta.uso !== undefined ? { uso: consulta.uso } : {}),
      ...(texto !== undefined && texto !== '' ? { texto } : {}),
    });
    return { items, total: items.length, tablas };
  }
}

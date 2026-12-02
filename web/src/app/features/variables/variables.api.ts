import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  VariablesQuerySchema,
  VariablesRespuestaSchema,
  type VariablesQuery,
  type VariablesRespuesta,
} from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1/variables';

/**
 * Cliente HTTP del catálogo de variables (solo Admin, solo lectura). La consulta y la respuesta se validan con los
 * esquemas de `@originacion/contracts`; lo que el servidor responda fuera del contrato falla en vez de aceptarse.
 */
@Injectable({ providedIn: 'root' })
export class VariablesApi {
  private readonly http = inject(HttpClient);

  /** `GET /variables?tabla&q&uso`: las columnas de la metadata, por tablón y posición, más el conteo por tablón. */
  async listar(consulta: VariablesQuery = {}): Promise<VariablesRespuesta> {
    const c = VariablesQuerySchema.parse(consulta);
    let params = new HttpParams();
    if (c.tabla) {
      params = params.set('tabla', c.tabla);
    }
    if (c.q) {
      params = params.set('q', c.q);
    }
    if (c.uso) {
      params = params.set('uso', c.uso);
    }
    return VariablesRespuestaSchema.parse(await firstValueFrom(this.http.get<unknown>(BASE, { params })));
  }
}

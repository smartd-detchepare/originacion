import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ConflictoVariableRespuestaSchema,
  CrearVariableSchema,
  EditarVariableSchema,
  EliminarVariableQuerySchema,
  ValidacionRespuestaSchema,
  VariableEliminadaRespuestaSchema,
  VariableEscrituraRespuestaSchema,
  VariablesQuerySchema,
  VariablesRespuestaSchema,
  type ConflictoVariableRespuesta,
  type CrearVariable,
  type EditarVariable,
  type ValidacionRespuesta,
  type VariableEliminadaRespuesta,
  type VariableEscrituraRespuesta,
  type VariablesQuery,
  type VariablesRespuesta,
} from '@originacion/contracts';
import { firstValueFrom, type Observable } from 'rxjs';

const BASE = '/api/v1/variables';

/**
 * Error HTTP de una llamada al catálogo, con su cuerpo interpretado: 409 `CONFLICTO` (con la ficha del servidor o
 * `null` si ya no existe), 400 `VALIDACION` (por ejemplo, código duplicado), 403 y 404.
 */
export class ErrorVariables extends Error {
  constructor(
    readonly status: number,
    private readonly cuerpo: unknown,
  ) {
    super(`No se pudo completar la operación del catálogo de variables (HTTP ${status}).`);
    this.name = 'ErrorVariables';
  }

  /** 409: no se escribió nada; `servidor` es la ficha actual o `null` si otro administrador la eliminó. */
  conflicto(): ConflictoVariableRespuesta | null {
    if (this.status !== 409) {
      return null;
    }
    const r = ConflictoVariableRespuestaSchema.safeParse(this.cuerpo);
    return r.success ? r.data : null;
  }

  /** 400 `VALIDACION` con la lista de errores por campo. */
  validacion(): ValidacionRespuesta | null {
    if (this.status !== 400) {
      return null;
    }
    const r = ValidacionRespuestaSchema.safeParse(this.cuerpo);
    return r.success ? r.data : null;
  }

  get sinPermiso(): boolean {
    return this.status === 403;
  }

  get noEncontrada(): boolean {
    return this.status === 404;
  }
}

/**
 * Cliente HTTP del catálogo de variables (solo Admin). Las consultas, los cuerpos y las respuestas se validan con los
 * esquemas de `@originacion/contracts`; lo que el servidor responda fuera del contrato falla en vez de aceptarse.
 */
@Injectable({ providedIn: 'root' })
export class VariablesApi {
  private readonly http = inject(HttpClient);

  /** `GET /variables?diccionario&q`: fichas no eliminadas (activas e inactivas), por código. */
  async listar(consulta: VariablesQuery = {}): Promise<VariablesRespuesta> {
    const c = VariablesQuerySchema.parse(consulta);
    let params = new HttpParams();
    if (c.diccionario) {
      params = params.set('diccionario', c.diccionario);
    }
    if (c.q) {
      params = params.set('q', c.q);
    }
    return VariablesRespuestaSchema.parse(await this.llamar(this.http.get<unknown>(BASE, { params })));
  }

  /** `POST /variables`. */
  async crear(datos: CrearVariable): Promise<VariableEscrituraRespuesta> {
    const cuerpo = CrearVariableSchema.parse(datos);
    return VariableEscrituraRespuestaSchema.parse(await this.llamar(this.http.post<unknown>(BASE, cuerpo)));
  }

  /** `PATCH /variables/:id`: solo los campos que cambian, más la versión que se leyó. */
  async editar(id: string, cambios: EditarVariable): Promise<VariableEscrituraRespuesta> {
    const cuerpo = EditarVariableSchema.parse(cambios);
    return VariableEscrituraRespuestaSchema.parse(
      await this.llamar(this.http.patch<unknown>(`${BASE}/${encodeURIComponent(id)}`, cuerpo)),
    );
  }

  /** `DELETE /variables/:id?version=N`: borrado lógico. */
  async eliminar(id: string, version: number): Promise<VariableEliminadaRespuesta> {
    const q = EliminarVariableQuerySchema.parse({ version });
    const params = new HttpParams().set('version', String(q.version));
    return VariableEliminadaRespuestaSchema.parse(
      await this.llamar(this.http.delete<unknown>(`${BASE}/${encodeURIComponent(id)}`, { params })),
    );
  }

  /** Ejecuta la llamada y convierte un error HTTP con respuesta en `ErrorVariables`. */
  private async llamar(peticion: Observable<unknown>): Promise<unknown> {
    try {
      return await firstValueFrom(peticion);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status > 0) {
        throw new ErrorVariables(error.status, error.error);
      }
      throw error;
    }
  }
}

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ConflictoUsuarioRespuestaSchema,
  CrearUsuarioSchema,
  EditarUsuarioSchema,
  UsuarioEscrituraRespuestaSchema,
  UsuariosRespuestaSchema,
  ValidacionRespuestaSchema,
  type ConflictoUsuarioRespuesta,
  type CrearUsuario,
  type EditarUsuario,
  type UsuarioEscrituraRespuesta,
  type UsuariosRespuesta,
  type ValidacionRespuesta,
} from '@originacion/contracts';
import { firstValueFrom, type Observable } from 'rxjs';

const BASE = '/api/v1/usuarios';

/**
 * Error HTTP de una llamada a usuarios, con su cuerpo interpretado: 409 `CONFLICTO` (versión, con el usuario del
 * servidor), 409 `CORREO_DUPLICADO`, 409 `ULTIMO_ADMIN`, 400 `VALIDACION`, 403 y 404.
 */
export class ErrorUsuarios extends Error {
  constructor(
    readonly status: number,
    private readonly cuerpo: unknown,
  ) {
    super(`No se pudo completar la operación de usuarios (HTTP ${status}).`);
    this.name = 'ErrorUsuarios';
  }

  /** `code` del cuerpo del error, si lo trae. */
  get codigo(): string | null {
    const c = (this.cuerpo as { code?: unknown } | null)?.code;
    return typeof c === 'string' ? c : null;
  }

  /** 409 por versión: no se escribió nada; `servidor` es el usuario actual. */
  conflicto(): ConflictoUsuarioRespuesta | null {
    if (this.status !== 409) {
      return null;
    }
    const r = ConflictoUsuarioRespuestaSchema.safeParse(this.cuerpo);
    return r.success ? r.data : null;
  }

  get correoDuplicado(): boolean {
    return this.status === 409 && this.codigo === 'CORREO_DUPLICADO';
  }

  get ultimoAdmin(): boolean {
    return this.status === 409 && this.codigo === 'ULTIMO_ADMIN';
  }

  /** 400 `VALIDACION` con la lista de errores. */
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

  get noEncontrado(): boolean {
    return this.status === 404;
  }
}

/** Cliente HTTP de los usuarios del ingreso simulado (solo Admin y solo `authMode` local). Valida con `contracts`. */
@Injectable({ providedIn: 'root' })
export class UsuariosApi {
  private readonly http = inject(HttpClient);

  /** `GET /usuarios`: todos, activos e inactivos, por nombre. */
  async listar(): Promise<UsuariosRespuesta> {
    return UsuariosRespuestaSchema.parse(await this.llamar(this.http.get<unknown>(BASE)));
  }

  /** `POST /usuarios`. */
  async crear(datos: CrearUsuario): Promise<UsuarioEscrituraRespuesta> {
    const cuerpo = CrearUsuarioSchema.parse(datos);
    return UsuarioEscrituraRespuestaSchema.parse(await this.llamar(this.http.post<unknown>(BASE, cuerpo)));
  }

  /** `PATCH /usuarios/:id`: solo los campos que cambian, más la versión que se leyó. */
  async editar(id: string, cambios: EditarUsuario): Promise<UsuarioEscrituraRespuesta> {
    const cuerpo = EditarUsuarioSchema.parse(cambios);
    return UsuarioEscrituraRespuestaSchema.parse(
      await this.llamar(this.http.patch<unknown>(`${BASE}/${encodeURIComponent(id)}`, cuerpo)),
    );
  }

  private async llamar(peticion: Observable<unknown>): Promise<unknown> {
    try {
      return await firstValueFrom(peticion);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status > 0) {
        throw new ErrorUsuarios(error.status, error.error);
      }
      throw error;
    }
  }
}

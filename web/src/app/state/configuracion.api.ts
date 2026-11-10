import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  BloqueoRespuestaSchema,
  ConfiguracionRespuestaSchema,
  ConflictoRespuestaSchema,
  GuardarCambiosRespuestaSchema,
  SinPermisoRespuestaSchema,
  SyncRespuestaSchema,
  ValidacionRespuestaSchema,
  type BloqueoRespuesta,
  type ConfiguracionRespuesta,
  type ConflictoRespuesta,
  type ErrorComun,
  type GuardarCambios,
  type GuardarCambiosRespuesta,
  type SinPermisoRespuesta,
  type SyncRespuesta,
  type ValidacionRespuesta,
} from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1/configuracion';

/** Cuerpo de un error de `POST /configuracion/cambios`, ya tipado según su `code` (o `null` si no es reconocible). */
export type CuerpoErrorGuardar =
  ConflictoRespuesta | BloqueoRespuesta | ValidacionRespuesta | SinPermisoRespuesta | ErrorComun;

/**
 * Error HTTP de `guardar` con su cuerpo tipado: 409 `CONFLICTO`, 423 `EDICION_BLOQUEADA`, 400 `VALIDACION`,
 * 403 `SIN_PERMISO`. Un cuerpo que no cumple el esquema de su `code` llega como `ErrorComun`, o `null` si ni siquiera
 * trae `code`.
 */
export class ErrorGuardar extends Error {
  constructor(
    readonly status: number,
    readonly cuerpo: CuerpoErrorGuardar | null,
  ) {
    super(`No se pudo guardar la configuración (HTTP ${status}).`);
    this.name = 'ErrorGuardar';
  }

  esConflicto(): this is ErrorGuardar & { cuerpo: ConflictoRespuesta } {
    return this.status === 409 && this.cuerpo?.code === 'CONFLICTO' && 'conflictos' in this.cuerpo;
  }

  esBloqueo(): this is ErrorGuardar & { cuerpo: BloqueoRespuesta } {
    return this.status === 423 && this.cuerpo?.code === 'EDICION_BLOQUEADA' && 'hastaIso' in this.cuerpo;
  }

  esValidacion(): this is ErrorGuardar & { cuerpo: ValidacionRespuesta } {
    return this.status === 400 && this.cuerpo?.code === 'VALIDACION' && 'errores' in this.cuerpo;
  }
}

/** Interpreta el cuerpo de un error según su `code`; lo que no cumple el esquema se devuelve como `ErrorComun`. */
export function interpretarCuerpoError(crudo: unknown): CuerpoErrorGuardar | null {
  if (crudo === null || typeof crudo !== 'object') {
    return null;
  }
  const code = (crudo as { code?: unknown }).code;
  const esquema =
    code === 'CONFLICTO'
      ? ConflictoRespuestaSchema
      : code === 'EDICION_BLOQUEADA'
        ? BloqueoRespuestaSchema
        : code === 'VALIDACION'
          ? ValidacionRespuestaSchema
          : code === 'SIN_PERMISO'
            ? SinPermisoRespuestaSchema
            : null;
  const tipado = esquema?.safeParse(crudo);
  if (tipado?.success) {
    return tipado.data;
  }
  return typeof code === 'string' && code.length > 0 ? (crudo as ErrorComun) : null;
}

/**
 * Cliente HTTP de la configuración. Las respuestas se validan con los esquemas de `@originacion/contracts`; si el
 * servidor responde algo que no los cumple, la llamada falla (un error de contrato no se acepta en silencio).
 */
@Injectable({ providedIn: 'root' })
export class ConfiguracionApi {
  private readonly http = inject(HttpClient);

  /** `GET /configuracion`: todos los ítems, la versión global y la hora del servidor. */
  async leer(): Promise<ConfiguracionRespuesta> {
    const crudo = await firstValueFrom(this.http.get<unknown>(BASE));
    return ConfiguracionRespuestaSchema.parse(crudo);
  }

  /** `GET /configuracion/cambios?desde=`: solo los ítems posteriores a esa versión (lista vacía si no hay). */
  async cambios(desde: number): Promise<SyncRespuesta> {
    const params = new HttpParams().set('desde', String(desde));
    const crudo = await firstValueFrom(this.http.get<unknown>(`${BASE}/cambios`, { params }));
    return SyncRespuestaSchema.parse(crudo);
  }

  /** `POST /configuracion/cambios`: guarda el lote todo o nada. Los errores 409, 423, 400 y 403 llegan como `ErrorGuardar`. */
  async guardar(lote: GuardarCambios): Promise<GuardarCambiosRespuesta> {
    try {
      const crudo = await firstValueFrom(this.http.post<unknown>(`${BASE}/cambios`, lote));
      return GuardarCambiosRespuestaSchema.parse(crudo);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status > 0) {
        throw new ErrorGuardar(error.status, interpretarCuerpoError(error.error));
      }
      throw error;
    }
  }
}

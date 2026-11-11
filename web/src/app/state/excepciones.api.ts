import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  BloqueoRespuestaSchema,
  ConflictoExcepcionesRespuestaSchema,
  ExcepcionesRespuestaSchema,
  GuardarExcepcionesRespuestaSchema,
  SinPermisoRespuestaSchema,
  ValidacionRespuestaSchema,
  type BloqueoRespuesta,
  type ConflictoExcepcionesRespuesta,
  type ErrorComun,
  type Excepcion,
  type GuardarExcepciones,
  type GuardarExcepcionesRespuesta,
  type SinPermisoRespuesta,
  type ValidacionRespuesta,
} from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1/excepciones';

/** Tamaño de página al leer la lista completa (el máximo que admite la API). */
export const TAMANO_PAGINA = 200;

/** Cuerpo de un error de `POST /excepciones/cambios`, tipado según su `code` (ninguno lleva RUT). */
export type CuerpoErrorExcepciones =
  ConflictoExcepcionesRespuesta | BloqueoRespuesta | ValidacionRespuesta | SinPermisoRespuesta | ErrorComun;

/** Error HTTP de `guardar` con su cuerpo tipado: 409 `CONFLICTO`, 423 `EDICION_BLOQUEADA`, 400 `VALIDACION`, 403. */
export class ErrorGuardarExcepciones extends Error {
  constructor(
    readonly status: number,
    readonly cuerpo: CuerpoErrorExcepciones | null,
  ) {
    super(`No se pudieron guardar las excepciones (HTTP ${status}).`);
    this.name = 'ErrorGuardarExcepciones';
  }

  esConflicto(): this is ErrorGuardarExcepciones & { cuerpo: ConflictoExcepcionesRespuesta } {
    return this.status === 409 && this.cuerpo?.code === 'CONFLICTO' && 'conflictos' in this.cuerpo;
  }

  esBloqueo(): this is ErrorGuardarExcepciones & { cuerpo: BloqueoRespuesta } {
    return this.status === 423 && this.cuerpo?.code === 'EDICION_BLOQUEADA' && 'hastaIso' in this.cuerpo;
  }

  esValidacion(): this is ErrorGuardarExcepciones & { cuerpo: ValidacionRespuesta } {
    return this.status === 400 && this.cuerpo?.code === 'VALIDACION' && 'errores' in this.cuerpo;
  }
}

/** Interpreta el cuerpo de un error según su `code`; lo que no cumple el esquema se devuelve como `ErrorComun`. */
export function interpretarCuerpoErrorExcepciones(crudo: unknown): CuerpoErrorExcepciones | null {
  if (crudo === null || typeof crudo !== 'object') {
    return null;
  }
  const code = (crudo as { code?: unknown }).code;
  const esquema =
    code === 'CONFLICTO'
      ? ConflictoExcepcionesRespuestaSchema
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

/** Cliente HTTP de las excepciones por RUT. Las respuestas se validan con los esquemas de `@originacion/contracts`. */
@Injectable({ providedIn: 'root' })
export class ExcepcionesApi {
  private readonly http = inject(HttpClient);

  /**
   * `GET /excepciones` recorriendo todas las páginas: la pantalla filtra, busca y pagina en el cliente porque
   * mezcla la lista del servidor con los cambios sin guardar. Un listado vacío termina el recorrido.
   */
  async listarTodas(): Promise<Excepcion[]> {
    const todas = new Map<string, Excepcion>();
    for (let pagina = 1; ; pagina++) {
      const params = new HttpParams().set('pagina', String(pagina)).set('tamano', String(TAMANO_PAGINA));
      const crudo = await firstValueFrom(this.http.get<unknown>(BASE, { params }));
      const { items, total } = ExcepcionesRespuestaSchema.parse(crudo);
      // Un alta concurrente corre el OFFSET y una fila puede venir en dos páginas: se deduplica por RUT.
      items.forEach((e) => todas.set(e.rut, e));
      if (items.length === 0 || todas.size >= total) {
        return [...todas.values()];
      }
    }
  }

  /** `POST /excepciones/cambios`: agregar, editar y quitar en una transacción. Los errores llegan como `ErrorGuardarExcepciones`. */
  async guardar(lote: GuardarExcepciones): Promise<GuardarExcepcionesRespuesta> {
    try {
      const crudo = await firstValueFrom(this.http.post<unknown>(`${BASE}/cambios`, lote));
      return GuardarExcepcionesRespuestaSchema.parse(crudo);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status > 0) {
        throw new ErrorGuardarExcepciones(error.status, interpretarCuerpoErrorExcepciones(error.error));
      }
      throw error;
    }
  }
}

import { randomUUID } from 'node:crypto';
import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { ErrorComun } from '@originacion/contracts';
import type { Request, Response } from 'express';

const CODIGO_POR_ESTADO: Readonly<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDACION',
  [HttpStatus.UNAUTHORIZED]: 'NO_AUTENTICADO',
  [HttpStatus.FORBIDDEN]: 'SIN_PERMISO',
  [HttpStatus.NOT_FOUND]: 'NO_ENCONTRADO',
  [HttpStatus.CONFLICT]: 'CONFLICTO',
  [HttpStatus.LOCKED]: 'EDICION_BLOQUEADA',
};

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Traduce toda excepción al formato de error común `{ code, message, requestId, ...detalle }`.
 * Los errores de dominio ya traen su `code`; el resto se deduce del estado HTTP.
 * Nunca devuelve ni registra stack traces, cuerpos de la petición ni query string.
 */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const header = req.headers['x-request-id'];
    const requestId = typeof header === 'string' && header.length > 0 && header.length <= 100 ? header : randomUUID();

    let estado = HttpStatus.INTERNAL_SERVER_ERROR;
    let cuerpo: ErrorComun = { code: 'ERROR_INTERNO', message: 'Error interno del servidor' };

    if (exception instanceof HttpException) {
      estado = exception.getStatus();
      const respuesta = exception.getResponse();
      if (esObjeto(respuesta) && typeof respuesta['code'] === 'string') {
        cuerpo = { ...respuesta, code: respuesta['code'] };
      } else {
        const mensaje =
          typeof respuesta === 'string' ? respuesta : esObjeto(respuesta) ? respuesta['message'] : undefined;
        cuerpo = {
          code: CODIGO_POR_ESTADO[estado] ?? 'ERROR',
          message: typeof mensaje === 'string' ? mensaje : exception.message,
        };
      }
    }

    if (estado >= 500) {
      // Solo el nombre del error y la ruta sin query: ni stack ni datos de negocio.
      const nombre = exception instanceof Error ? exception.name : typeof exception;
      this.logger.error({ msg: 'Error no controlado', error: nombre, metodo: req.method, ruta: req.path, requestId });
    }

    res.status(estado).json({ ...cuerpo, requestId });
  }
}

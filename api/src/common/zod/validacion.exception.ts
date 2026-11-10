import { BadRequestException } from '@nestjs/common';
import type { ValidacionRespuesta } from '@originacion/contracts';

/** 400 con el formato de `ValidacionRespuestaSchema` (`code: VALIDACION` más la lista de errores por ruta). */
export class ValidacionException extends BadRequestException {
  constructor(errores: ValidacionRespuesta['errores'], message = 'Los datos enviados no son válidos') {
    super({ code: 'VALIDACION', message, errores });
  }
}

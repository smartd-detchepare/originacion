import { ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import type { BloqueoRespuesta, ConflictoRespuesta } from '@originacion/contracts';

/** 423: la edición está bloqueada por la ventana horaria de `p_bloqueo`. */
export class EdicionBloqueadaException extends HttpException {
  constructor(bloqueo: Pick<BloqueoRespuesta, 'desde' | 'hasta' | 'hastaIso'>) {
    super(
      {
        code: 'EDICION_BLOQUEADA',
        message: 'La edición está bloqueada por el horario del proceso diario',
        desde: bloqueo.desde,
        hasta: bloqueo.hasta,
        hastaIso: bloqueo.hastaIso,
      },
      HttpStatus.LOCKED,
    );
  }
}

/** 409: alguna versión base no coincide con la del servidor. Trae la versión del servidor de cada ítem en conflicto. */
export class ConflictoException extends ConflictException {
  constructor(conflictos: ConflictoRespuesta['conflictos']) {
    super({ code: 'CONFLICTO', message: 'Otro analista guardó antes', conflictos });
  }
}

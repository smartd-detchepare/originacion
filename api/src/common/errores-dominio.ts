import { ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import type {
  BloqueoRespuesta,
  ConflictoExcepcionesRespuesta,
  ConflictoRespuesta,
  ConflictoVariableRespuesta,
} from '@originacion/contracts';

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

/**
 * 409 de las excepciones por RUT: cada conflicto va por operación e índice del cuerpo enviado, nunca por RUT
 * (los errores no llevan RUT, ni en el mensaje ni en el detalle).
 */
export class ConflictoExcepcionesException extends ConflictException {
  constructor(conflictos: ConflictoExcepcionesRespuesta['conflictos']) {
    super({ code: 'CONFLICTO', message: 'Otro analista modificó estos RUT antes', conflictos });
  }
}

/** 409 del catálogo de variables: la versión base no coincide. `servidor` es la ficha actual o null si ya no existe. */
export class ConflictoVariableException extends ConflictException {
  constructor(servidor: ConflictoVariableRespuesta['servidor']) {
    super({ code: 'CONFLICTO', message: 'Otro administrador modificó esta variable antes', servidor });
  }
}

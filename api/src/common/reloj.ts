import { Injectable } from '@nestjs/common';

/** Fuente de la hora actual. Inyectable para fijarla en pruebas; no usar `new Date()` suelto en servicios. */
export abstract class Reloj {
  abstract ahora(): Date;
}

@Injectable()
export class RelojSistema extends Reloj {
  ahora(): Date {
    return new Date();
  }
}

import { Injectable } from '@nestjs/common';

/** Fuente de la hora actual. Inyectable para fijarla en pruebas; no usar `new Date()` suelto en servicios. */
export abstract class Reloj {
  abstract ahora(): Date;
}

@Injectable()
export class RelojSistema extends Reloj {
  /** `fijo`: hora simulada (solo la entrega `resolverFakeNow`); sin ella, la hora real. */
  constructor(private readonly fijo: Date | null = null) {
    super();
  }

  ahora(): Date {
    return this.fijo === null ? new Date() : new Date(this.fijo.getTime());
  }
}

/**
 * `FAKE_NOW` solo vale con `NODE_ENV=development`; en cualquier otro entorno (producción incluida) se ignora.
 * Devuelve `null` si no hay hora simulada o no es una fecha válida.
 */
export function resolverFakeNow(nodeEnv: string, fakeNow: string | undefined): Date | null {
  if (nodeEnv !== 'development' || fakeNow === undefined || fakeNow === '') return null;
  const fecha = new Date(fakeNow);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

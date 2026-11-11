import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** Cada cuánto se refresca el "ahora" (T4.6 revisa el bloqueo horario con este mismo reloj). */
export const INTERVALO_RELOJ_MS = 30_000;

/**
 * Reloj del cliente: `ahora` (ms desde epoch) se actualiza solo cada 30 s. Las pantallas que muestran "hoy" o la hora
 * (vigencia de `p_full`, "Ahora: bloqueado…", estado del proceso) lo leen de aquí, así una prueba puede fijarlo con
 * `fijar()` sin depender del reloj real.
 */
@Injectable({ providedIn: 'root' })
export class Reloj {
  private readonly _ahora = signal(Date.now());
  private fijo: number | null = null;

  readonly ahora = this._ahora.asReadonly();

  constructor() {
    const temporizador = setInterval(() => this.actualizar(), INTERVALO_RELOJ_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(temporizador));
  }

  /** Vuelve a leer la hora (o la fijada). */
  actualizar(): void {
    this._ahora.set(this.fijo ?? Date.now());
  }

  /** Solo para pruebas: congela el reloj en un instante (ms); `null` lo devuelve a la hora real. */
  fijar(ms: number | null): void {
    this.fijo = ms;
    this.actualizar();
  }
}

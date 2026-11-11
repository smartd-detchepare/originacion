import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** Cada cuánto se refresca el "ahora" (T4.6 revisa el bloqueo horario con este mismo reloj). */
export const INTERVALO_RELOJ_MS = 30_000;

/**
 * Único reloj de la web: `ahora` (ms desde epoch) es la hora del servidor, o sea la hora local más el desfase que
 * `sincronizar()` guarda en cada carga y sondeo de configuración (así `FAKE_NOW` de la API mueve también la web), y se
 * refresca solo cada 30 s. Las pantallas y el store (bloqueo horario, vigencia de `p_full`, "Ahora: bloqueado…", KPI,
 * estado del proceso) lo leen de aquí; una prueba puede congelarlo con `fijar()`, que gana sobre el desfase.
 */
@Injectable({ providedIn: 'root' })
export class Reloj {
  private readonly _ahora = signal(Date.now());
  private fijo: number | null = null;
  /** Hora del servidor menos hora local (ms); 0 mientras no se conozca la del servidor. */
  private desfase = 0;

  readonly ahora = this._ahora.asReadonly();

  constructor() {
    const temporizador = setInterval(() => this.actualizar(), INTERVALO_RELOJ_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(temporizador));
  }

  /** Vuelve a leer la hora (la fijada, o la local más el desfase del servidor). */
  actualizar(): void {
    this._ahora.set(this.fijo ?? Date.now() + this.desfase);
  }

  /** Registra la hora del servidor (`ahora` de la respuesta, ISO) y actualiza el reloj. Un valor inválido se ignora. */
  sincronizar(horaServidor: string): void {
    const servidor = Date.parse(horaServidor);
    if (Number.isNaN(servidor)) {
      return;
    }
    this.desfase = servidor - Date.now();
    this._ahora.set(this.fijo ?? servidor);
  }

  /** Solo para pruebas: congela el reloj en un instante (ms); `null` lo devuelve a la hora del servidor/real. */
  fijar(ms: number | null): void {
    this.fijo = ms;
    this.actualizar();
  }
}

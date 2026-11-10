import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  mensaje: string;
}

/** Duración por omisión de un aviso, en milisegundos (como el prototipo). */
export const DURACION_TOAST_MS = 3500;

/** Avisos breves (`toast()` del prototipo). Los avisos se encolan y cada uno expira por su cuenta. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly _toasts = signal<readonly Toast[]>([]);
  private siguienteId = 1;

  /** Avisos visibles, del más antiguo al más reciente. Los muestra `ToastHostComponent`. */
  readonly toasts = this._toasts.asReadonly();

  mostrar(mensaje: string, duracionMs = DURACION_TOAST_MS): void {
    const id = this.siguienteId++;
    this._toasts.update((lista) => [...lista, { id, mensaje }]);
    setTimeout(() => this.cerrar(id), duracionMs);
  }

  cerrar(id: number): void {
    this._toasts.update((lista) => lista.filter((t) => t.id !== id));
  }
}

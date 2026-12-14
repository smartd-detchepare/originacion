import { Injectable, signal } from '@angular/core';

/** Clave de `localStorage` donde se recuerda si el menú lateral está colapsado. */
export const CLAVE_MENU_COLAPSADO = 'originacion.menuColapsado';

/** Estado del menú lateral (expandido o solo íconos). Se recuerda en el navegador; por defecto está expandido. */
@Injectable({ providedIn: 'root' })
export class MenuColapsado {
  private readonly _colapsado = signal(leer());
  readonly colapsado = this._colapsado.asReadonly();

  alternar(): void {
    const nuevo = !this._colapsado();
    this._colapsado.set(nuevo);
    try {
      localStorage.setItem(CLAVE_MENU_COLAPSADO, String(nuevo));
    } catch {
      // Sin almacenamiento disponible: el menú igual cambia, solo que no se recuerda.
    }
  }
}

function leer(): boolean {
  try {
    return localStorage.getItem(CLAVE_MENU_COLAPSADO) === 'true';
  } catch {
    return false;
  }
}

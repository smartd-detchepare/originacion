import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../core/auth/auth.service';
import { ConfiguracionStore } from './configuracion.store';
import { ExcepcionesStore } from './excepciones.store';

/**
 * Avisa al cerrar o recargar la pestaña con cambios sin guardar (`beforeunload`). El listener se registra una sola
 * vez (`activar` es idempotente) y se quita al cerrar sesión (`desactivar`). Sin sesión no avisa: el cierre de sesión
 * ya pidió confirmación y puede recargar la página (modo Entra).
 */
@Injectable({ providedIn: 'root' })
export class AvisoSalida {
  private readonly ventana = inject(DOCUMENT).defaultView;
  private readonly store = inject(ConfiguracionStore);
  private readonly excepciones = inject(ExcepcionesStore);
  private readonly auth = inject(AuthService);
  private activo = false;

  private readonly alSalir = (evento: BeforeUnloadEvent): void => {
    if (this.auth.usuario() !== null && (this.store.dirtyIds().length > 0 || this.excepciones.cantidad() > 0)) {
      evento.preventDefault();
    }
  };

  activar(): void {
    if (!this.activo && this.ventana) {
      this.ventana.addEventListener('beforeunload', this.alSalir);
      this.activo = true;
    }
  }

  desactivar(): void {
    if (this.activo && this.ventana) {
      this.ventana.removeEventListener('beforeunload', this.alSalir);
      this.activo = false;
    }
  }
}

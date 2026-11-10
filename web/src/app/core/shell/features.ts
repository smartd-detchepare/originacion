import { Injectable, inject, signal } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';

/** Feature flags de la interfaz. El valor real llegará con la configuración runtime. */
@Injectable({ providedIn: 'root' })
export class Features {
  readonly excepciones = signal(false);
}

/** Deja entrar a /excepciones solo si el flag está activo; si no, vuelve al inicio. */
export const excepcionesHabilitadas: CanMatchFn = () =>
  inject(Features).excepciones() ? true : inject(Router).parseUrl('/restricciones');

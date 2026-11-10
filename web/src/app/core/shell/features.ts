import { Injectable, computed, inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { ConfigRuntime } from '../config/config-runtime';

/** Feature flags de la interfaz, tomados de `features` en `/config.json`. */
@Injectable({ providedIn: 'root' })
export class Features {
  private readonly config = inject(ConfigRuntime);

  readonly excepciones = computed(() => this.config.feature('excepciones'));
}

/** Deja entrar a /excepciones solo si el flag está activo; si no, vuelve al inicio. */
export const excepcionesHabilitadas: CanMatchFn = () =>
  inject(Features).excepciones() ? true : inject(Router).parseUrl('/restricciones');

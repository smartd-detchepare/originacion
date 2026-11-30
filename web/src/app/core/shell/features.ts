import { Injectable, computed, inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { ConfigRuntime } from '../config/config-runtime';

/** Feature flags de la interfaz, tomados de `features` en `/config.json`. */
@Injectable({ providedIn: 'root' })
export class Features {
  private readonly config = inject(ConfigRuntime);

  readonly excepciones = computed(() => this.config.feature('excepciones'));
  /** El ingreso simulado (y por tanto la gestión de usuarios de prueba) solo existe con `authMode` local. */
  readonly usuarios = computed(() => this.config.cargada() && this.config.authMode() === 'local');
}

/** Deja entrar a /excepciones solo si el flag está activo; si no, vuelve al inicio. */
export const excepcionesHabilitadas: CanMatchFn = () =>
  inject(Features).excepciones() ? true : inject(Router).parseUrl('/restricciones');

/** Deja entrar a /usuarios solo con `authMode` local (en `entra` la API responde 404); si no, vuelve al inicio. */
export const usuariosHabilitados: CanMatchFn = () =>
  inject(Features).usuarios() ? true : inject(Router).parseUrl('/restricciones');

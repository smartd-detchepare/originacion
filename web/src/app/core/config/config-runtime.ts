import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { ConfigRuntimeSchema, type ConfigRuntime as ConfigRuntimeDatos } from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

/**
 * Configuración de runtime (`GET /config.json`, fuera de `/api`). Se carga una sola vez con un inicializador de la
 * aplicación, antes de la primera navegación, y se valida con el esquema de `@originacion/contracts`.
 */
@Injectable({ providedIn: 'root' })
export class ConfigRuntime {
  private readonly http = inject(HttpClient);
  private readonly _datos = signal<ConfigRuntimeDatos | null>(null);

  readonly datos = this._datos.asReadonly();
  readonly cargada = computed(() => this._datos() !== null);
  readonly authMode = computed(() => this.requerir().authMode);
  readonly features = computed(() => this._datos()?.features ?? {});
  readonly pollMs = computed(() => this.requerir().pollMs);

  /** Pide y valida `/config.json`. Falla si la respuesta no cumple el esquema. */
  async cargar(): Promise<void> {
    const crudo = await firstValueFrom(this.http.get<unknown>('/config.json'));
    this._datos.set(ConfigRuntimeSchema.parse(crudo));
  }

  /** Fija la configuración sin pedirla (pruebas). */
  fijar(datos: ConfigRuntimeDatos): void {
    this._datos.set(ConfigRuntimeSchema.parse(datos));
  }

  feature(nombre: string): boolean {
    return this.features()[nombre] === true;
  }

  /** Datos de la configuración; falla si todavía no se cargó (error de programación, no de usuario). */
  requerir(): ConfigRuntimeDatos {
    const datos = this._datos();
    if (!datos) {
      throw new Error('La configuración de runtime todavía no se cargó.');
    }
    return datos;
  }
}

/** Inicializador de la aplicación: carga la configuración de runtime. */
export function cargarConfigRuntime(): Promise<void> {
  return inject(ConfigRuntime).cargar();
}

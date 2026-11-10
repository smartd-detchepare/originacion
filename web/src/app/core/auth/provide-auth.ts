import { EnvironmentInjector, Injectable, Provider, inject } from '@angular/core';
import { ConfigRuntime } from '../config/config-runtime';
import { AuthService } from './auth.service';
import { DevAuthService } from './dev-auth.service';

/** Guarda la implementación de Entra una vez cargada (su código se descarga solo en modo `entra`). */
@Injectable({ providedIn: 'root' })
export class AuthEntraCargado {
  servicio: AuthService | null = null;
}

/** Elige la implementación según `authMode` de `/config.json` (que ya debe estar cargada). */
export function crearAuthService(): AuthService {
  if (inject(ConfigRuntime).authMode() !== 'entra') {
    return inject(DevAuthService);
  }
  const entra = inject(AuthEntraCargado).servicio;
  if (!entra) {
    throw new Error('El modo Entra necesita llamar antes a prepararAuth().');
  }
  return entra;
}

/** En modo `entra` descarga MSAL y deja listo el servicio; en modo local no hace nada. Va tras cargar la configuración. */
export async function prepararAuth(): Promise<void> {
  if (inject(ConfigRuntime).authMode() !== 'entra') {
    return;
  }
  const holder = inject(AuthEntraCargado);
  const padre = inject(EnvironmentInjector);
  const { crearServicioEntra } = await import('./entra');
  holder.servicio = crearServicioEntra(padre);
}

export function provideAuth(): Provider[] {
  return [{ provide: AuthService, useFactory: crearAuthService }];
}

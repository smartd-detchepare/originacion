import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { MSAL_INSTANCE, MsalService } from '@azure/msal-angular';
import { PublicClientApplication } from '@azure/msal-browser';
import { inject } from '@angular/core';
import { ConfigRuntime } from '../config/config-runtime';
import { AuthService, RUTA_SESION_CERRADA } from './auth.service';
import { MsalAuthService } from './msal-auth.service';

// Este archivo es el único que importa MSAL y se carga con `import()` solo en modo `entra`: así el modo local no
// descarga ~600 kB de librería de identidad.

/** Cliente MSAL (se construye una vez, con los datos de `/config.json`). */
export function crearClienteMsal(): PublicClientApplication {
  const { clientId, tenantId } = inject(ConfigRuntime).requerir();
  if (!clientId || !tenantId) {
    throw new Error('Falta clientId o tenantId en la configuración para el modo Entra.');
  }
  return new PublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      redirectUri: window.location.origin,
      postLogoutRedirectUri: `${window.location.origin}${RUTA_SESION_CERRADA}`,
    },
    cache: { cacheLocation: 'sessionStorage' },
  });
}

/** Crea `MsalAuthService` en un inyector hijo que además provee MSAL. */
export function crearServicioEntra(padre: EnvironmentInjector): AuthService {
  const hijo = createEnvironmentInjector(
    [{ provide: MSAL_INSTANCE, useFactory: crearClienteMsal }, MsalService, MsalAuthService],
    padre,
  );
  return hijo.get(MsalAuthService);
}

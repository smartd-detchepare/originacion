import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  Injector,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
  runInInjectionContext,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { authInterceptor, errorInterceptor } from './core/auth/interceptores';
import { prepararAuth, provideAuth } from './core/auth/provide-auth';
import { cargarConfigRuntime } from './core/config/config-runtime';
import { provideConfiguracion } from './state/provide-configuracion';
import { SyncService } from './state/sync.service';

/** Primero la configuración (decide el modo de acceso) y después la sesión: van en orden, no en paralelo. */
async function iniciarAplicacion(): Promise<void> {
  const injector = inject(Injector);
  await cargarConfigRuntime();
  await runInInjectionContext(injector, prepararAuth);
  await injector.get(AuthService).inicializar();
  // Con sesión (o cuando se inicie), carga y sincroniza la configuración; se crea aquí para no adelantarse al modo de acceso.
  injector.get(SyncService);
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, errorInterceptor])),
    provideAuth(),
    provideConfiguracion(),
    provideAppInitializer(iniciarAplicacion),
  ],
};

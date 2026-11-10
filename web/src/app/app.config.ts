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

/** Primero la configuración (decide el modo de acceso) y después la sesión: van en orden, no en paralelo. */
async function iniciarAplicacion(): Promise<void> {
  const injector = inject(Injector);
  await cargarConfigRuntime();
  await runInInjectionContext(injector, prepararAuth);
  await injector.get(AuthService).inicializar();
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, errorInterceptor])),
    provideAuth(),
    provideAppInitializer(iniciarAplicacion),
  ],
};

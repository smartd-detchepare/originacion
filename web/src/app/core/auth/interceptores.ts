import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { ToastService } from '../../shared/toast/toast.service';
import { AuthService } from './auth.service';

/** Solo las llamadas a la API llevan el token (nunca `/config.json` ni terceros). */
function esLlamadaApi(url: string): boolean {
  return url.startsWith('/api/');
}

export const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción.';

/** Agrega `Authorization: Bearer` a las llamadas a `/api/`. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!esLlamadaApi(req.url)) {
    return next(req);
  }
  const auth = inject(AuthService);
  return from(auth.obtenerToken()).pipe(
    switchMap((token) => next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req)),
  );
};

/**
 * 401: la sesión no vale; se limpia y se lleva al login. 403: aviso de falta de permiso. El resto (incluidos 409 y 423,
 * que maneja el store) pasa sin tocar. Los servicios se piden solo al fallar una llamada a `/api/`: la petición de
 * `/config.json` (que decide el modo de acceso) pasa por aquí antes de que `AuthService` pueda crearse.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  if (!esLlamadaApi(req.url)) {
    return next(req);
  }
  const injector = inject(Injector);
  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        if (error.status === 401) {
          const auth = injector.get(AuthService);
          auth.limpiarSesion();
          const destino = auth.exigirSesion();
          if (destino) {
            void injector.get(Router).navigateByUrl(destino);
          }
        } else if (error.status === 403) {
          injector.get(ToastService).mostrar(MENSAJE_SIN_PERMISO);
        }
      }
      return throwError(() => error);
    }),
  );
};

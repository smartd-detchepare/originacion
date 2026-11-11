import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { ConfigRuntime } from '../config/config-runtime';
import { AuthService } from './auth.service';

/** Guard del shell: sin sesión, al login. Solo oculta la interfaz; la API es quien protege. */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.usuario() ? true : auth.exigirSesion();
};

/** Pantallas de administración (`/variables`): solo el rol Admin; el resto vuelve al inicio. La API es quien protege. */
export const soloAdmin: CanMatchFn = () => (inject(AuthService).esAdmin() ? true : inject(Router).parseUrl('/'));

/** `/login-dev` solo existe en modo local y no tiene sentido con una sesión abierta. */
export const loginDevGuard: CanActivateFn = () => {
  const router = inject(Router);
  if (inject(ConfigRuntime).authMode() !== 'local' || inject(AuthService).usuario()) {
    return router.parseUrl('/');
  }
  return true;
};

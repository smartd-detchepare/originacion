import { Injectable, NotFoundException, type CanActivate } from '@nestjs/common';
import { DevTokenService } from './dev-token.service.js';

/**
 * Hace que `POST /dev/token` no exista (404, igual que una ruta desconocida) si no es `AUTH_MODE=local`
 * fuera de producción. Corre antes de los pipes: ni siquiera valida el cuerpo.
 */
@Injectable()
export class DevTokenHabilitadoGuard implements CanActivate {
  constructor(private readonly devToken: DevTokenService) {}

  canActivate(): boolean {
    if (!this.devToken.habilitado) throw new NotFoundException();
    return true;
  }
}

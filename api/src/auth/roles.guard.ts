import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Rol } from '@originacion/contracts';
import { ES_PUBLICO, ROLES_PERMITIDOS, type RequestConUsuario } from './decoradores.js';

/**
 * Guard global de autorización por rol; corre después de `JwtAuthGuard`.
 * Falla cerrado: una ruta no pública sin `@Roles(...)` responde 403 (los endpoints para "todos" declaran los tres roles).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const destinos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(ES_PUBLICO, destinos) === true) return true;

    const usuario = contexto.switchToHttp().getRequest<RequestConUsuario>().usuario;
    if (usuario === undefined) {
      throw new UnauthorizedException({ code: 'NO_AUTENTICADO', message: 'No autenticado' });
    }
    const permitidos = this.reflector.getAllAndOverride<readonly Rol[] | undefined>(ROLES_PERMITIDOS, destinos);
    if (permitidos === undefined || !permitidos.includes(usuario.rol)) {
      throw new ForbiddenException({ code: 'SIN_PERMISO', message: 'No tiene permiso para esta operación' });
    }
    return true;
  }
}

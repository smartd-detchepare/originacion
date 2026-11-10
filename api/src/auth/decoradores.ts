import {
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
  type CustomDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Rol, Usuario as UsuarioAutenticado } from '@originacion/contracts';
import type { Request } from 'express';

export const ES_PUBLICO = 'auth:publico';
export const ROLES_PERMITIDOS = 'auth:roles';

/** Request con el usuario que dejó `JwtAuthGuard`. */
export interface RequestConUsuario extends Request {
  usuario?: UsuarioAutenticado;
}

/** Marca una ruta como pública: se salta la autenticación y los roles. */
export const Public = (): CustomDecorator => SetMetadata(ES_PUBLICO, true);

/** Roles que pueden usar la ruta (en el controller o en el método). Una ruta no pública sin `@Roles` se rechaza con 403. */
export const Roles = (...roles: Rol[]): CustomDecorator<string> => SetMetadata(ROLES_PERMITIDOS, roles);

/** Inyecta el usuario autenticado de la request. */
export const Usuario = createParamDecorator((_datos: unknown, contexto: ExecutionContext): UsuarioAutenticado => {
  const usuario = contexto.switchToHttp().getRequest<RequestConUsuario>().usuario;
  if (usuario === undefined) throw new UnauthorizedException({ code: 'NO_AUTENTICADO', message: 'No autenticado' });
  return usuario;
});

import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ES_PUBLICO, type RequestConUsuario } from './decoradores.js';
import { SinRolError, TOKEN_VERIFIER, type TokenVerifier } from './token-verifier.js';

/** Largo máximo aceptado para un token; evita verificar basura enorme. */
const LARGO_MAX_TOKEN = 8192;

/**
 * Guard global de autenticación. Todo lo que no lleve `@Public()` exige `Authorization: Bearer <token>`.
 * Delega la verificación en `TokenVerifier` y deja el usuario en `request.usuario`.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(TOKEN_VERIFIER) private readonly verificador: TokenVerifier,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const publico = this.reflector.getAllAndOverride<boolean | undefined>(ES_PUBLICO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (publico === true) return true;

    const req = contexto.switchToHttp().getRequest<RequestConUsuario>();
    const token = extraerBearer(req.headers.authorization);
    if (token === undefined) throw noAutenticado();

    try {
      req.usuario = await this.verificador.verificar(token);
    } catch (error) {
      if (error instanceof SinRolError) {
        throw new ForbiddenException({ code: 'SIN_PERMISO', message: 'No tiene un rol asignado en el Mantenedor' });
      }
      throw noAutenticado(); // cualquier otro fallo (firma, expiración, proveedor caído) es 401, sin detalle
    }
    return true;
  }
}

const noAutenticado = (): UnauthorizedException =>
  new UnauthorizedException({ code: 'NO_AUTENTICADO', message: 'Token ausente o inválido' });

function extraerBearer(cabecera: string | undefined): string | undefined {
  if (cabecera === undefined) return undefined;
  const coincide = /^Bearer +(\S+)$/i.exec(cabecera);
  const token = coincide?.[1];
  return token !== undefined && token.length <= LARGO_MAX_TOKEN ? token : undefined;
}

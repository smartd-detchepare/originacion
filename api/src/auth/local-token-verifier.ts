import { ClaimsSchema, type Usuario } from '@originacion/contracts';
import { jwtVerify } from 'jose';
import { ALGORITMO_LOCAL, EMISOR_LOCAL, claveLocal } from './local-jwt.js';
import { TokenInvalidoError, type TokenVerifier } from './token-verifier.js';
import { construirUsuario, rolMasAlto } from './usuario.js';
import type { UsuarioLocalRepository } from './usuario-local.repository.js';

/**
 * Modo `local`: JWT HS256 firmado con `DEV_JWT_SECRET` (los emite `POST /dev/token`). En cada request revalida el
 * correo en la tabla `usuario`: inexistente o inactivo → token inválido (401); nombre y rol vigentes salen de la tabla,
 * no del token (si un Admin cambia un rol, aplica de inmediato).
 */
export class LocalTokenVerifier implements TokenVerifier {
  private readonly clave: Uint8Array;

  constructor(
    secreto: string,
    private readonly audiencia: string,
    private readonly usuarios: Pick<UsuarioLocalRepository, 'buscar'>,
  ) {
    if (secreto.length < 16) throw new Error('DEV_JWT_SECRET debe tener al menos 16 caracteres');
    this.clave = claveLocal(secreto);
  }

  async verificar(token: string): Promise<Usuario> {
    try {
      const { payload } = await jwtVerify(token, this.clave, {
        algorithms: [ALGORITMO_LOCAL], // fija el algoritmo: sin `none` ni confusión HS/RS
        issuer: EMISOR_LOCAL,
        audience: this.audiencia,
        requiredClaims: ['exp'],
      });
      const claims = ClaimsSchema.parse(payload);
      if (rolMasAlto(claims.roles) === undefined) throw new TokenInvalidoError();
      const registrado = await this.usuarios.buscar(claims.preferred_username);
      if (registrado === undefined || !registrado.activo) throw new TokenInvalidoError();
      return construirUsuario(registrado.correo, registrado.nombre, registrado.rol);
    } catch (error) {
      throw error instanceof TokenInvalidoError ? error : new TokenInvalidoError();
    }
  }
}

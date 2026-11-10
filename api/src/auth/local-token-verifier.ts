import { ClaimsSchema, type Usuario } from '@originacion/contracts';
import { jwtVerify } from 'jose';
import { ALGORITMO_LOCAL, EMISOR_LOCAL, claveLocal } from './local-jwt.js';
import { TokenInvalidoError, type TokenVerifier } from './token-verifier.js';
import { construirUsuario, rolMasAlto } from './usuario.js';

/** Modo `local`: JWT HS256 firmado con `DEV_JWT_SECRET` (los emite `POST /dev/token`). */
export class LocalTokenVerifier implements TokenVerifier {
  private readonly clave: Uint8Array;

  constructor(
    secreto: string,
    private readonly audiencia: string,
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
      const rol = rolMasAlto(claims.roles);
      if (rol === undefined) throw new TokenInvalidoError();
      return construirUsuario(claims.preferred_username, claims.name, rol);
    } catch (error) {
      throw error instanceof TokenInvalidoError ? error : new TokenInvalidoError();
    }
  }
}

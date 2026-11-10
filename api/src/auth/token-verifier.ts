import type { Usuario } from '@originacion/contracts';

/**
 * Verifica un token de acceso y devuelve el usuario autenticado. Es la única pieza que depende del proveedor
 * de identidad (JWT local, Entra ID o, si se decide, IAM de GCP): el guard y los controllers solo ven esta interfaz.
 *
 * Contrato: lanza `TokenInvalidoError` si el token no sirve (ausente, mal formado, firma, expiración, emisor,
 * audiencia) y `SinRolError` si el token es válido pero no trae un rol del Mantenedor.
 */
export interface TokenVerifier {
  verificar(token: string): Promise<Usuario>;
}

/** Token de inyección de `TokenVerifier`. */
export const TOKEN_VERIFIER = Symbol('TOKEN_VERIFIER');

/** El token no es válido. El mensaje es genérico: nunca incluye el token ni sus claims. */
export class TokenInvalidoError extends Error {
  constructor(message = 'Token inválido') {
    super(message);
    this.name = 'TokenInvalidoError';
  }
}

/** El token es válido pero el usuario no tiene ningún rol del Mantenedor. */
export class SinRolError extends Error {
  constructor() {
    super('El usuario no tiene un rol del Mantenedor');
    this.name = 'SinRolError';
  }
}

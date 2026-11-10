import { RolSchema, type Rol, type Usuario } from '@originacion/contracts';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { SinRolError, TokenInvalidoError, type TokenVerifier } from './token-verifier.js';
import { construirUsuario, rolMasAlto } from './usuario.js';

/** App Roles de la aplicación en Entra ID: `Mantenedor.Admin`, `Mantenedor.Editor`, `Mantenedor.Lector`. */
const PREFIJO_APP_ROLE = 'Mantenedor.';

export interface EntraOpciones {
  tenantId: string;
  audiencia: string;
  /** Resolutor de claves; por defecto el JWKS remoto del tenant. Las pruebas inyectan uno local. */
  claves?: JWTVerifyGetKey;
}

/** Modo `entra`: token de acceso RS256 emitido por Microsoft Entra ID para esta API. */
export class EntraTokenVerifier implements TokenVerifier {
  private readonly emisor: string;
  private readonly audiencia: string;
  private readonly claves: JWTVerifyGetKey;

  constructor(opciones: EntraOpciones) {
    const tenant = encodeURIComponent(opciones.tenantId);
    this.emisor = `https://login.microsoftonline.com/${tenant}/v2.0`;
    this.audiencia = opciones.audiencia;
    this.claves =
      opciones.claves ?? createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenant}/discovery/v2.0/keys`));
  }

  async verificar(token: string): Promise<Usuario> {
    let claims: Record<string, unknown>;
    try {
      const { payload } = await jwtVerify(token, this.claves, {
        algorithms: ['RS256'],
        issuer: this.emisor,
        audience: this.audiencia,
        requiredClaims: ['exp'],
      });
      claims = payload;
    } catch {
      throw new TokenInvalidoError();
    }
    const rol = rolDeEntra(claims['roles']);
    if (rol === undefined) throw new SinRolError();
    return construirUsuario(claims['preferred_username'], claims['name'], rol);
  }
}

/** Traduce el claim `roles` (App Roles) al rol del Mantenedor de mayor privilegio; ignora cualquier otro valor. */
function rolDeEntra(valor: unknown): Rol | undefined {
  if (!Array.isArray(valor)) return undefined;
  const roles = valor.flatMap((v: unknown) => {
    if (typeof v !== 'string' || !v.startsWith(PREFIJO_APP_ROLE)) return [];
    const rol = RolSchema.safeParse(v.slice(PREFIJO_APP_ROLE.length));
    return rol.success ? [rol.data] : [];
  });
  return rolMasAlto(roles);
}

import { SignJWT, type JWTPayload } from 'jose';

/** Ayudas para firmar tokens en las pruebas (los `*.testing.ts` no entran al build). */
export const SECRETO_PRUEBA = 'un-secreto-de-prueba-largo';

export interface OpcionesToken {
  secreto?: string;
  emisor?: string;
  audiencia?: string;
  /** Expiración: texto de `jose` ('1h'), número (epoch en segundos) o `null` para no poner `exp`. */
  expira?: string | number | null;
  alg?: string;
}

export async function firmarToken(claims: JWTPayload, opciones: OpcionesToken = {}): Promise<string> {
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: opciones.alg ?? 'HS256' })
    .setIssuer(opciones.emisor ?? 'originacion-mantenedor-local')
    .setAudience(opciones.audiencia ?? 'api://originacion-mantenedor')
    .setIssuedAt();
  if (opciones.expira !== null) jwt.setExpirationTime(opciones.expira ?? '1h');
  return jwt.sign(new TextEncoder().encode(opciones.secreto ?? SECRETO_PRUEBA));
}

export const CLAIMS_EDITOR = {
  sub: 'pedro.soto@demo.local',
  preferred_username: 'pedro.soto@demo.local',
  name: 'Pedro Soto',
  roles: ['Editor'],
} satisfies JWTPayload;

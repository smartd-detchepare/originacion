import { SignJWT, generateKeyPair, type JWTPayload } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { EntraTokenVerifier } from './entra-token-verifier.js';
import { SinRolError, TokenInvalidoError } from './token-verifier.js';

const TENANT = '11111111-2222-3333-4444-555555555555';
const EMISOR = `https://login.microsoftonline.com/${TENANT}/v2.0`;
const AUDIENCIA = 'api://originacion-mantenedor';

describe('EntraTokenVerifier', () => {
  let privada: CryptoKey;
  let verificador: EntraTokenVerifier;

  beforeAll(async () => {
    const claves = await generateKeyPair('RS256');
    privada = claves.privateKey;
    // Resolutor de claves local: no hay red en las pruebas unitarias.
    verificador = new EntraTokenVerifier({ tenantId: TENANT, audiencia: AUDIENCIA, claves: () => claves.publicKey });
  });

  const firmar = (
    claims: JWTPayload,
    { emisor = EMISOR, audiencia = AUDIENCIA, expira = '1h' as string | number | null, clave = privada } = {},
  ): Promise<string> => {
    const jwt = new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(emisor)
      .setAudience(audiencia)
      .setIssuedAt();
    if (expira !== null) jwt.setExpirationTime(expira);
    return jwt.sign(clave);
  };

  const claimsBase = { preferred_username: 'Ana.Rojas@bice.cl', name: 'Ana Rojas', roles: ['Mantenedor.Editor'] };

  it('toma rol, nombre y correo de los claims de Entra', async () => {
    expect(await verificador.verificar(await firmar(claimsBase))).toEqual({
      correo: 'ana.rojas@bice.cl',
      nombre: 'Ana Rojas',
      iniciales: 'AR',
      rol: 'Editor',
    });
  });

  it.each([
    [['Mantenedor.Lector', 'Mantenedor.Admin'], 'Admin'],
    [['Mantenedor.Lector'], 'Lector'],
    [['Otra.App', 'Mantenedor.Editor', 'Mantenedor.Inventado'], 'Editor'],
  ])('roles %j → %s', async (roles, esperado) => {
    const usuario = await verificador.verificar(await firmar({ ...claimsBase, roles }));
    expect(usuario.rol).toBe(esperado);
  });

  it.each([[undefined], [[]], [['Otra.App', 'Admin']], ['Mantenedor.Admin']])(
    'sin un App Role del Mantenedor (%j) → SinRolError',
    async (roles) => {
      await expect(verificador.verificar(await firmar({ ...claimsBase, roles } as JWTPayload))).rejects.toThrow(
        SinRolError,
      );
    },
  );

  it('rechaza emisor y audiencia ajenos, tokens vencidos y sin exp', async () => {
    const malos = [
      await firmar(claimsBase, { emisor: 'https://login.microsoftonline.com/otro-tenant/v2.0' }),
      await firmar(claimsBase, { audiencia: 'api://otra-api' }),
      await firmar(claimsBase, { expira: Math.floor(Date.now() / 1000) - 60 }),
      await firmar(claimsBase, { expira: null }),
      await firmar(claimsBase, { clave: (await generateKeyPair('RS256')).privateKey }),
    ];
    for (const token of malos) {
      await expect(verificador.verificar(token)).rejects.toThrow(TokenInvalidoError);
    }
  });

  it('rechaza un token HS256 aunque el resto de los claims sea correcto', async () => {
    const token = await new SignJWT(claimsBase)
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(EMISOR)
      .setAudience(AUDIENCIA)
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('un-secreto-de-prueba-largo'));
    await expect(verificador.verificar(token)).rejects.toThrow(TokenInvalidoError);
  });

  it('rechaza un token sin correo o sin nombre', async () => {
    await expect(verificador.verificar(await firmar({ ...claimsBase, preferred_username: undefined }))).rejects.toThrow(
      TokenInvalidoError,
    );
    await expect(verificador.verificar(await firmar({ ...claimsBase, name: undefined }))).rejects.toThrow(
      TokenInvalidoError,
    );
  });

  it('rechaza basura', async () => {
    await expect(verificador.verificar('no-es-un-jwt')).rejects.toThrow(TokenInvalidoError);
  });
});

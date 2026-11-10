import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { USUARIOS_DEMO } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.schema.js';
import { DevTokenHabilitadoGuard } from './dev-token.guard.js';
import { DevTokenService } from './dev-token.service.js';
import { LocalTokenVerifier } from './local-token-verifier.js';
import { SECRETO_PRUEBA } from './token.testing.js';

const AUDIENCIA = 'api://originacion-mantenedor';

const servicio = (env: Partial<Env>): DevTokenService => {
  const valores: Partial<Env> = {
    AUTH_MODE: 'local',
    NODE_ENV: 'development',
    DEV_JWT_SECRET: SECRETO_PRUEBA,
    AZURE_API_AUDIENCE: AUDIENCIA,
    ...env,
  };
  return new DevTokenService({ get: (clave: keyof Env) => valores[clave] } as unknown as ConfigService<Env, true>);
};

describe('DevTokenService', () => {
  it.each([
    ['local', 'development', true],
    ['local', 'test', true],
    ['local', 'production', false],
    ['entra', 'development', false],
    ['entra', 'production', false],
  ] as const)('AUTH_MODE=%s NODE_ENV=%s → habilitado=%s', (AUTH_MODE, NODE_ENV, esperado) => {
    expect(servicio({ AUTH_MODE, NODE_ENV }).habilitado).toBe(esperado);
  });

  it('sin secreto válido queda deshabilitado', () => {
    expect(servicio({ DEV_JWT_SECRET: '' }).habilitado).toBe(false);
  });

  it('en producción el guard responde 404 y el servicio se niega a firmar, aun con AUTH_MODE=local', async () => {
    const produccion = servicio({ NODE_ENV: 'production' });
    expect(() => new DevTokenHabilitadoGuard(produccion).canActivate()).toThrow(NotFoundException);
    await expect(produccion.emitir('pedro.soto@demo.local')).rejects.toThrow(NotFoundException);
  });

  it('emite un token que el verificador local acepta, para cada usuario de demo', async () => {
    const verificador = new LocalTokenVerifier(SECRETO_PRUEBA, AUDIENCIA);
    for (const demo of USUARIOS_DEMO) {
      const { token } = await servicio({}).emitir(demo.correo.toUpperCase());
      const usuario = await verificador.verificar(token);
      expect(usuario).toMatchObject({ correo: demo.correo, nombre: demo.nombre, rol: demo.rol });
    }
  });

  it('rechaza un correo que no es de demo', async () => {
    await expect(servicio({}).emitir('intruso@bice.cl')).rejects.toMatchObject({ status: 400 });
  });
});

import { describe, expect, it } from 'vitest';
import { validarEnv } from './env.schema.js';

const base = { AUTH_MODE: 'local', DEV_JWT_SECRET: 'un-secreto-de-prueba-largo' };

describe('validarEnv', () => {
  it('aplica valores por defecto y convierte tipos', () => {
    const env = validarEnv({ ...base, PORT: '3100', FEATURE_EXCEPCIONES: 'true' });
    expect(env.PORT).toBe(3100);
    expect(env.POLL_MS).toBe(2000);
    expect(env.FEATURE_EXCEPCIONES).toBe(true);
    expect(env.TZ_NEGOCIO).toBe('America/Santiago');
  });

  it('exige DEV_JWT_SECRET con AUTH_MODE=local', () => {
    expect(() => validarEnv({ AUTH_MODE: 'local' })).toThrow(/DEV_JWT_SECRET/);
  });

  it('exige los datos de Entra con AUTH_MODE=entra', () => {
    expect(() => validarEnv({ AUTH_MODE: 'entra' })).toThrow(/AZURE_TENANT_ID.*AZURE_SPA_CLIENT_ID/);
    expect(validarEnv({ AUTH_MODE: 'entra', AZURE_TENANT_ID: 't', AZURE_SPA_CLIENT_ID: 'c' }).AUTH_MODE).toBe('entra');
  });

  it('rechaza el modo local en producción y valores inválidos sin exponer el valor', () => {
    expect(() => validarEnv({ ...base, NODE_ENV: 'production' })).toThrow(/producción/);
    expect(() => validarEnv({ ...base, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => validarEnv({ ...base, AUTH_MODE: 'otro-valor-secreto' })).not.toThrow(/otro-valor-secreto/);
  });

  it('FAKE_NOW: se acepta en desarrollo, se rechaza en producción y exige formato ISO con zona', () => {
    const f = '2026-11-10T23:30:00-03:00';
    expect(validarEnv({ ...base, NODE_ENV: 'development', FAKE_NOW: f }).FAKE_NOW).toBe(f);
    expect(validarEnv(base).FAKE_NOW).toBe('');
    expect(() =>
      validarEnv({
        NODE_ENV: 'production',
        AUTH_MODE: 'entra',
        AZURE_TENANT_ID: 't',
        AZURE_SPA_CLIENT_ID: 'c',
        FAKE_NOW: f,
      }),
    ).toThrow(/FAKE_NOW/);
    expect(() => validarEnv({ ...base, FAKE_NOW: '23:30' })).toThrow(/FAKE_NOW/);
  });
});

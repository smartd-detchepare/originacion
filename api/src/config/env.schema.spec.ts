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

  it('TEAMS_WEBHOOK_URL y WEB_URL_BASE: vacías por defecto; deben ser URL válidas', () => {
    const env = validarEnv(base);
    expect(env.TEAMS_WEBHOOK_URL).toBe('');
    expect(env.WEB_URL_BASE).toBe('');
    expect(
      validarEnv({ ...base, TEAMS_WEBHOOK_URL: 'https://x.example/hook', WEB_URL_BASE: 'http://localhost:4200' }),
    ).toMatchObject({ TEAMS_WEBHOOK_URL: 'https://x.example/hook' });
    expect(() => validarEnv({ ...base, TEAMS_WEBHOOK_URL: 'no-es-url-secreta' })).toThrow(/TEAMS_WEBHOOK_URL/);
    expect(() => validarEnv({ ...base, TEAMS_WEBHOOK_URL: 'no-es-url-secreta' })).not.toThrow(/no-es-url-secreta/);
    expect(() => validarEnv({ ...base, WEB_URL_BASE: 'ftp://x' })).toThrow(/WEB_URL_BASE/);
  });

  it('en producción el webhook exige https y WEB_URL_BASE', () => {
    const prod = { NODE_ENV: 'production', AUTH_MODE: 'entra', AZURE_TENANT_ID: 't', AZURE_SPA_CLIENT_ID: 'c' };
    expect(() =>
      validarEnv({ ...prod, TEAMS_WEBHOOK_URL: 'http://x.example/h', WEB_URL_BASE: 'https://app.cl' }),
    ).toThrow(/https/);
    expect(() => validarEnv({ ...prod, TEAMS_WEBHOOK_URL: 'https://x.example/h' })).toThrow(/WEB_URL_BASE/);
    expect(
      validarEnv({ ...prod, TEAMS_WEBHOOK_URL: 'https://x.example/h', WEB_URL_BASE: 'https://app.cl' }).WEB_URL_BASE,
    ).toBe('https://app.cl');
    expect(validarEnv(prod).TEAMS_WEBHOOK_URL).toBe(''); // sin webhook no se exige nada
  });

  it('PUBLICACION_SCHEMA: por defecto mantenedor_propuesta; rechaza un identificador inválido', () => {
    expect(validarEnv(base).PUBLICACION_SCHEMA).toBe('mantenedor_propuesta');
    expect(validarEnv(base).PUBLICACION_HABILITADA).toBe(true);
    expect(validarEnv({ ...base, PUBLICACION_HABILITADA: 'false' }).PUBLICACION_HABILITADA).toBe(false);
    expect(validarEnv({ ...base, PUBLICACION_SCHEMA: 'mantenedor' }).PUBLICACION_SCHEMA).toBe('mantenedor');
    for (const malo of ['x;DROP', '1abc', 'a-b', 'a.b', '']) {
      expect(() => validarEnv({ ...base, PUBLICACION_SCHEMA: malo })).toThrow(/PUBLICACION_SCHEMA/);
    }
  });
});

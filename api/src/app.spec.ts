import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigRuntimeSchema, HealthSchema } from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module.js';
import { configurarApp } from './app.setup.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
  process.env['FEATURE_EXCEPCIONES'] = 'false';
  process.env['POLL_MS'] = '2000';
});

describe('AppModule', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health responde 200 con el formato del contrato', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(HealthSchema.safeParse(res.body).success).toBe(true);
  });

  it('GET /config.json (sin prefijo) responde la config de runtime', async () => {
    const res = await request(app.getHttpServer()).get('/config.json');
    expect(res.status).toBe(200);
    expect(ConfigRuntimeSchema.safeParse(res.body).success).toBe(true);
    expect(res.body).toMatchObject({ authMode: 'local', pollMs: 2000, features: { excepciones: false } });
    expect(JSON.stringify(res.body)).not.toContain('un-secreto');
  });

  it('GET /api/v1/config.json no existe', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/config.json');
    expect(res.status).toBe(404);
  });
});

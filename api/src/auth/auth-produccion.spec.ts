import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthSchema } from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../app.module.js';
import { configurarApp } from '../app.setup.js';
import { SpannerService } from '../spanner/index.js';
import { CLAIMS_EDITOR, firmarToken } from './token.testing.js';

// Producción de verdad: `NODE_ENV=production` con Entra (el esquema de entorno ya prohíbe `local` en producción).
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'production';
  process.env['AUTH_MODE'] = 'entra';
  process.env['AZURE_TENANT_ID'] = '11111111-2222-3333-4444-555555555555';
  process.env['AZURE_SPA_CLIENT_ID'] = '66666666-7777-8888-9999-000000000000';
  process.env['AZURE_API_AUDIENCE'] = 'api://originacion-mantenedor';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo'; // aunque esté definido, /dev/token no puede existir
});

describe('Producción (AUTH_MODE=entra, NODE_ENV=production)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SpannerService)
      .useValue({ consultar: () => Promise.resolve([{ ok: 1 }]) })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /dev/token responde 404, con o sin cuerpo válido, igual que una ruta inexistente', async () => {
    const valido = await http().post('/api/v1/dev/token').send({ correo: 'luis.perez@demo.local' });
    const invalido = await http().post('/api/v1/dev/token').send({});
    const inexistente = await http().post('/api/v1/dev/otra-cosa').send({});
    expect(valido.status).toBe(404);
    expect(invalido.status).toBe(404);
    expect(inexistente.status).toBe(404);
    expect(valido.body).toMatchObject({ code: 'NO_ENCONTRADO' });
    expect(JSON.stringify(valido.body)).not.toContain('token');
  });

  it('/usuarios responde 404 aunque falte el token o el verbo no exista (la tabla no existe en modo Entra)', async () => {
    for (const [metodo, ruta] of [
      ['get', '/api/v1/usuarios'],
      ['post', '/api/v1/usuarios'],
      ['patch', '/api/v1/usuarios/x'],
    ] as const) {
      const res = await http()[metodo](ruta).send({});
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ code: 'NO_ENCONTRADO' });
    }
  });

  it('un token HS256 de desarrollo no vale en modo Entra (401)', async () => {
    const token = await firmarToken(CLAIMS_EDITOR);
    expect((await http().get('/api/v1/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });

  it('sin token se exige autenticación (401) y health sigue público', async () => {
    expect((await http().get('/api/v1/me')).status).toBe(401);
    const res = await http().get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(HealthSchema.safeParse(res.body).success).toBe(true);
  });
});

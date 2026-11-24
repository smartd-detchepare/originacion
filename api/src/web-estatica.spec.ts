import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { servirWeb } from './web-estatica.js';

@Controller()
class PruebaController {
  @Get('config.json')
  config(): object {
    return { ok: true };
  }

  @Get('api/v1/health')
  health(): object {
    return { status: 'ok' };
  }
}

describe('servirWeb', () => {
  const dir = mkdtempSync(join(tmpdir(), 'web-estatica-'));
  let app: NestExpressApplication;

  beforeAll(async () => {
    mkdirSync(join(dir, 'media'));
    writeFileSync(join(dir, 'index.html'), '<html>angular</html>');
    writeFileSync(join(dir, 'main.js'), 'console.log(1)');
    const modulo = await Test.createTestingModule({ controllers: [PruebaController] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    expect(servirWeb(app, dir)).toBe(true);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('sirve index.html en / y en rutas de Angular', async () => {
    for (const ruta of ['/', '/restricciones', '/login-dev']) {
      const res = await request(app.getHttpServer()).get(ruta).set('Accept', 'text/html');
      expect(res.status).toBe(200);
      expect(res.text).toContain('angular');
    }
  });

  it('sirve los archivos estáticos y da 404 a los con extensión que no existen', async () => {
    expect((await request(app.getHttpServer()).get('/main.js')).status).toBe(200);
    expect((await request(app.getHttpServer()).get('/no-existe.js')).status).toBe(404);
  });

  it('no pisa la API ni config.json', async () => {
    expect((await request(app.getHttpServer()).get('/api/v1/health').set('Accept', 'text/html')).body).toEqual({
      status: 'ok',
    });
    expect((await request(app.getHttpServer()).get('/config.json').set('Accept', 'text/html')).body).toEqual({
      ok: true,
    });
    expect((await request(app.getHttpServer()).get('/api/v1/nada').set('Accept', 'text/html')).status).toBe(404);
  });

  it('no se activa si no hay build', () => {
    expect(servirWeb(app, join(dir, 'vacio'))).toBe(false);
  });
});

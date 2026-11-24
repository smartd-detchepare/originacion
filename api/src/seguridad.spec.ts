import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module.js';
import { configurarApp } from './app.setup.js';
import { opcionesHelmet } from './seguridad.js';
import { SpannerService } from './spanner/index.js';
import { servirWeb } from './web-estatica.js';

vi.hoisted(() => {
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
  process.env['FEATURE_EXCEPCIONES'] = 'false';
  process.env['POLL_MS'] = '2000';
});

/** Directivas de una cabecera `Content-Security-Policy` como mapa `directiva → valores`. */
function directivas(csp: string): Map<string, string[]> {
  return new Map(
    csp
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((p) => p[0] !== '')
      .map(([nombre, ...valores]) => [nombre ?? '', valores]),
  );
}

describe('cabeceras de seguridad (helmet)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seguridad-'));
  let app: NestExpressApplication;

  beforeAll(async () => {
    writeFileSync(join(dir, 'index.html'), '<html>angular</html>');
    writeFileSync(join(dir, 'main.js'), 'console.log(1)');
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SpannerService)
      .useValue({ consultar: () => Promise.resolve([{ ok: 1 }]) })
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app, { produccion: false, entra: false }); // mismo orden que `main.ts`: seguridad primero, luego la web estática
    servirWeb(app, dir);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const consultas = [
    ['/ (index.html)', '/', 'text/html'],
    ['una ruta SPA', '/restricciones', 'text/html'],
    ['un archivo estático', '/main.js', '*/*'],
    ['/api/v1/health', '/api/v1/health', 'application/json'],
    ['/config.json', '/config.json', 'application/json'],
    ['un 404 de la API', '/api/v1/no-existe', 'application/json'],
  ] as const;

  it.each(consultas)('%s lleva todas las cabeceras de seguridad', async (_nombre, ruta, accept) => {
    const res = await request(app.getHttpServer()).get(ruta).set('Accept', accept);
    const csp = directivas(String(res.headers['content-security-policy']));

    expect(csp.get('default-src')).toEqual(["'self'"]);
    expect(csp.get('script-src')).toEqual(["'self'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
    expect(csp.get('frame-src')).toEqual(["'none'"]);
    expect(csp.get('form-action')).toEqual(["'self'"]);
    expect(csp.get('connect-src')).toEqual(["'self'"]); // AUTH_MODE=local: sin Entra
    expect(csp.get('img-src')).toEqual(["'self'"]);
    expect(csp.get('font-src')).toEqual(["'self'"]);
    expect(csp.has('upgrade-insecure-requests')).toBe(false); // fuera de producción

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeUndefined(); // solo en producción
    expect(res.headers['access-control-allow-origin']).toBeUndefined(); // sin CORS
  });

  it('la CSP no permite eval ni scripts en línea, y no abre ningún comodín', async () => {
    const res = await request(app.getHttpServer()).get('/').set('Accept', 'text/html');
    const csp = String(res.headers['content-security-policy']);
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('wasm-unsafe-eval');
    expect(csp).not.toMatch(/(^|[\s;])\*/);
    expect(csp).not.toContain('http:');
    expect(directivas(csp).get('script-src')).not.toContain("'unsafe-inline'");
    // `unsafe-inline` solo en estilos (Angular inyecta <style> en ejecución; ver comentario en seguridad.ts).
    const conInline = [...directivas(csp)].filter(([, v]) => v.includes("'unsafe-inline'")).map(([d]) => d);
    expect(conInline).toEqual(['style-src']);
  });

  it('una petición cross-origin no recibe cabeceras CORS', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').set('Origin', 'https://otro.ejemplo.cl');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('opcionesHelmet', () => {
  const cabeceras = async (opciones: Parameters<typeof opcionesHelmet>[0]) => {
    const express = (await import('express')).default;
    const helmet = (await import('helmet')).default;
    const app = express();
    app.use(helmet(opcionesHelmet(opciones)));
    app.get('/', (_req, res) => void res.send('ok'));
    return (await request(app).get('/')).headers;
  };

  it('en producción suma HSTS y upgrade-insecure-requests', async () => {
    const h = await cabeceras({ produccion: true, entra: false });
    expect(h['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    expect(directivas(String(h['content-security-policy'])).has('upgrade-insecure-requests')).toBe(true);
  });

  it('en modo entra, connect-src permite solo el propio origen y login.microsoftonline.com', async () => {
    const h = await cabeceras({ produccion: false, entra: true });
    expect(directivas(String(h['content-security-policy'])).get('connect-src')).toEqual([
      "'self'",
      'https://login.microsoftonline.com',
    ]);
  });
});

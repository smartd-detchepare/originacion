import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

type FilaSesion = {
  id: string;
  usuario: string;
  usuario_nombre: string;
  inicio: string;
};

describe('Autenticación contra Spanner (emulador, base temporal)', () => {
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;

  const sesionesDe = (usuario: string): Promise<FilaSesion[]> =>
    spanner.consultar<FilaSesion>(
      'SELECT id, usuario, usuario_nombre, inicio FROM mantenedor_config.sesion_log WHERE usuario = @usuario',
      {
        usuario,
      },
    );
  const tokenDe = async (correo: string): Promise<string> => {
    const res = await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo });
    expect(res.status).toBe(200);
    return (res.body as { token: string }).token;
  };

  beforeAll(async () => {
    base = await crearBaseTemporal();
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    spanner = app.get(SpannerService);
  });

  afterAll(async () => {
    await app?.close();
    await base?.borrar();
  });

  it('POST /sesion con un token válido inserta la fila en sesion_log', async () => {
    const antes = Date.now();
    const res = await request(app.getHttpServer())
      .post('/api/v1/sesion')
      .set('Authorization', `Bearer ${await tokenDe('pedro.soto@demo.local')}`);
    expect(res.status).toBe(204);

    const filas = await sesionesDe('pedro.soto@demo.local');
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ usuario: 'pedro.soto@demo.local', usuario_nombre: 'Pedro Soto' });
    expect(filas[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    // `inicio` lo fija Spanner con el commit timestamp: es reciente (margen por el reloj del emulador).
    expect(Math.abs(Date.parse(filas[0]?.inicio ?? '') - antes)).toBeLessThan(60_000);
  });

  it('cada POST /sesion agrega una fila nueva; el Lector también puede registrar su sesión', async () => {
    const token = await tokenDe('carla.munoz@demo.local');
    for (let i = 0; i < 2; i++) {
      await request(app.getHttpServer()).post('/api/v1/sesion').set('Authorization', `Bearer ${token}`).expect(204);
    }
    const filas = await sesionesDe('carla.munoz@demo.local');
    expect(filas).toHaveLength(2);
    expect(new Set(filas.map((f) => f.id)).size).toBe(2);
  });

  it('sin token o con token inválido no se escribe nada', async () => {
    await request(app.getHttpServer()).post('/api/v1/sesion').expect(401);
    await request(app.getHttpServer()).post('/api/v1/sesion').set('Authorization', 'Bearer basura').expect(401);
    expect(await sesionesDe('luis.perez@demo.local')).toHaveLength(0);
  });

  it('GET /me responde con el usuario del token', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${await tokenDe('luis.perez@demo.local')}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ correo: 'luis.perez@demo.local', nombre: 'Luis Pérez', iniciales: 'LP', rol: 'Admin' });
  });
});

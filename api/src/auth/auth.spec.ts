import { Controller, Get, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigRuntimeSchema, HealthSchema, USUARIOS_DEMO, UsuarioSchema, type Rol } from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../app.module.js';
import { configurarApp } from '../app.setup.js';
import { SpannerService, type Tx } from '../spanner/index.js';
import { Roles } from './decoradores.js';
import { CLAIMS_EDITOR, SECRETO_PRUEBA, firmarToken } from './token.testing.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
  process.env['AZURE_API_AUDIENCE'] = 'api://originacion-mantenedor';
});

/** Endpoints que existen solo en estas pruebas: el 403 del Lector y el rechazo de rutas sin `@Roles`. */
@Controller('prueba')
class PruebaController {
  @Post('editor')
  @Roles('Editor', 'Admin')
  soloEditores(): { ok: true } {
    return { ok: true };
  }

  @Get('sin-roles')
  sinRoles(): { ok: true } {
    return { ok: true };
  }
}

describe('Autenticación y roles (modo local)', () => {
  let app: INestApplication;
  const ejecutar = vi.fn<(sql: string, params?: Record<string, unknown>) => Promise<number>>();
  // El verificador local y `/dev/token` leen la tabla `usuario`: se simula con los 4 de demo (activos).
  const spanner = {
    consultar: (sql: string, params?: Record<string, unknown>) => {
      if (!sql.includes('FROM mantenedor_config.usuario')) return Promise.resolve([{ ok: 1 }]);
      const demo = USUARIOS_DEMO.find((u) => u.correo === params?.['correo']);
      return Promise.resolve(demo === undefined ? [] : [{ ...demo, activo: true }]);
    },
    runInTransaction: (fn: (tx: Tx) => Promise<unknown>) => fn({ ejecutar, consultar: () => Promise.resolve([]) }),
  };

  const http = () => request(app.getHttpServer());
  const bearer = (token: string): [string, string] => ['Authorization', `Bearer ${token}`];
  const tokenDe = async (correo: string): Promise<string> => {
    const res = await http().post('/api/v1/dev/token').send({ correo });
    expect(res.status).toBe(200);
    return (res.body as { token: string }).token;
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule], controllers: [PruebaController] })
      .overrideProvider(SpannerService)
      .useValue(spanner)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  beforeEach(() => {
    ejecutar.mockReset().mockResolvedValue(1);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('401: sin token o token inválido', () => {
    it.each([
      ['/api/v1/me', 'get'] as const,
      ['/api/v1/sesion', 'post'] as const,
      ['/api/v1/prueba/editor', 'post'] as const,
    ])('sin token en %s', async (ruta, metodo) => {
      const res = await http()[metodo](ruta);
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ code: 'NO_AUTENTICADO' });
      expect(typeof (res.body as { requestId: unknown }).requestId).toBe('string');
    });

    it('esquema de autorización distinto de Bearer', async () => {
      const res = await http().get('/api/v1/me').set('Authorization', 'Basic cGVkcm86Y2xhdmU=');
      expect(res.status).toBe(401);
    });

    it('token que no es un JWT', async () => {
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer('basura'))
        ).status,
      ).toBe(401);
    });

    it('token expirado', async () => {
      const token = await firmarToken(CLAIMS_EDITOR, { expira: Math.floor(Date.now() / 1000) - 60 });
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer(token))
        ).status,
      ).toBe(401);
    });

    it('token firmado con otra clave', async () => {
      const token = await firmarToken(CLAIMS_EDITOR, { secreto: 'otra-clave-distinta-muy-larga' });
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer(token))
        ).status,
      ).toBe(401);
    });

    it('token sin exp, con emisor o audiencia ajenos', async () => {
      const malos = [
        await firmarToken(CLAIMS_EDITOR, { expira: null }),
        await firmarToken(CLAIMS_EDITOR, { emisor: 'https://otro-emisor' }),
        await firmarToken(CLAIMS_EDITOR, { audiencia: 'api://otra-api' }),
      ];
      for (const token of malos) {
        expect(
          (
            await http()
              .get('/api/v1/me')
              .set(...bearer(token))
          ).status,
        ).toBe(401);
      }
    });

    it('token con algoritmo distinto de HS256 (HS512) aunque la clave sea la correcta', async () => {
      const token = await firmarToken(CLAIMS_EDITOR, { alg: 'HS512' });
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer(token))
        ).status,
      ).toBe(401);
    });

    it('token sin rol válido o con rol inventado', async () => {
      const sinRol = await firmarToken({ ...CLAIMS_EDITOR, roles: [] });
      const inventado = await firmarToken({ ...CLAIMS_EDITOR, roles: ['SuperAdmin'] });
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer(sinRol))
        ).status,
      ).toBe(401);
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer(inventado))
        ).status,
      ).toBe(401);
    });

    it('el 401 no incluye el token en la respuesta', async () => {
      const res = await http()
        .get('/api/v1/me')
        .set(...bearer('abc.def.ghi'));
      expect(JSON.stringify(res.body)).not.toContain('abc.def.ghi');
    });
  });

  describe('403: roles en el backend', () => {
    it('el Lector no puede usar un endpoint de Editor/Admin', async () => {
      const res = await http()
        .post('/api/v1/prueba/editor')
        .set(...bearer(await tokenDe('carla.munoz@demo.local')));
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ code: 'SIN_PERMISO' });
    });

    it.each(['pedro.soto@demo.local', 'luis.perez@demo.local'])('%s sí puede', async (correo) => {
      const res = await http()
        .post('/api/v1/prueba/editor')
        .set(...bearer(await tokenDe(correo)));
      expect(res.status).toBe(201);
    });

    it('el rol sale solo del token: un encabezado o cuerpo con otro rol no lo cambia', async () => {
      const res = await http()
        .post('/api/v1/prueba/editor')
        .set(...bearer(await tokenDe('carla.munoz@demo.local')))
        .set('X-Rol', 'Admin')
        .send({ rol: 'Admin' });
      expect(res.status).toBe(403);
    });

    it('una ruta no pública sin @Roles falla cerrado (403) incluso para Admin', async () => {
      const res = await http()
        .get('/api/v1/prueba/sin-roles')
        .set(...bearer(await tokenDe('luis.perez@demo.local')));
      expect(res.status).toBe(403);
    });
  });

  describe('GET /me', () => {
    it.each([
      ['pedro.soto@demo.local', 'Pedro Soto', 'PS', 'Editor'],
      ['ana.rojas@demo.local', 'Ana Rojas', 'AR', 'Editor'],
      ['luis.perez@demo.local', 'Luis Pérez', 'LP', 'Admin'],
      ['carla.munoz@demo.local', 'Carla Muñoz', 'CM', 'Lector'],
    ] as [string, string, string, Rol][])('%s', async (correo, nombre, iniciales, rol) => {
      const res = await http()
        .get('/api/v1/me')
        .set(...bearer(await tokenDe(correo)));
      expect(res.status).toBe(200);
      expect(UsuarioSchema.parse(res.body)).toEqual({ correo, nombre, iniciales, rol });
    });
  });

  describe('POST /sesion', () => {
    it('204 y registra el inicio de sesión del usuario del token con parámetros', async () => {
      const res = await http()
        .post('/api/v1/sesion')
        .set(...bearer(await tokenDe('carla.munoz@demo.local')));
      expect(res.status).toBe(204);
      expect(res.text).toBe('');
      expect(ejecutar).toHaveBeenCalledOnce();
      const [sql, params] = ejecutar.mock.calls[0] ?? [];
      expect(sql).toContain('INSERT INTO mantenedor_config.sesion_log');
      expect(sql).not.toContain('carla'); // nada interpolado
      expect(params).toMatchObject({ usuario: 'carla.munoz@demo.local', usuarioNombre: 'Carla Muñoz' });
    });

    it('sin token no escribe nada', async () => {
      await http().post('/api/v1/sesion').expect(401);
      expect(ejecutar).not.toHaveBeenCalled();
    });
  });

  describe('POST /dev/token (AUTH_MODE=local, fuera de producción)', () => {
    it('emite un JWT HS256 con expiración para un usuario de demo', async () => {
      const token = await tokenDe('pedro.soto@demo.local');
      const [cabecera, cuerpo] = token
        .split('.')
        .slice(0, 2) // cabecera y cuerpo; la firma no es JSON
        .map((p) => JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>);
      expect(cabecera).toMatchObject({ alg: 'HS256' });
      expect(cuerpo).toMatchObject({
        roles: ['Editor'],
        name: 'Pedro Soto',
        preferred_username: 'pedro.soto@demo.local',
      });
      expect(typeof cuerpo?.['exp']).toBe('number');
    });

    it('correo desconocido o cuerpo inválido → 400', async () => {
      expect((await http().post('/api/v1/dev/token').send({ correo: 'intruso@bice.cl' })).status).toBe(400);
      expect((await http().post('/api/v1/dev/token').send({})).status).toBe(400);
    });

    it('no firma con la clave de otro entorno: el secreto de prueba es el que verifica', async () => {
      const token = await tokenDe('luis.perez@demo.local');
      const otro = await firmarToken({ ...CLAIMS_EDITOR }, { secreto: `${SECRETO_PRUEBA}-x` });
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer(token))
        ).status,
      ).toBe(200);
      expect(
        (
          await http()
            .get('/api/v1/me')
            .set(...bearer(otro))
        ).status,
      ).toBe(401);
    });
  });

  describe('rutas públicas', () => {
    it('GET /api/v1/health', async () => {
      const res = await http().get('/api/v1/health');
      expect(res.status).toBe(200);
      expect(HealthSchema.safeParse(res.body).success).toBe(true);
    });

    it('GET /config.json', async () => {
      const res = await http().get('/config.json');
      expect(res.status).toBe(200);
      expect(ConfigRuntimeSchema.safeParse(res.body).success).toBe(true);
    });
  });
});

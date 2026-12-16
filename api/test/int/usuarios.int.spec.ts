import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  USUARIOS_DEMO,
  USUARIOS_INICIALES,
  type ConflictoUsuarioRespuesta,
  type UsuarioEscrituraRespuesta,
  type UsuariosRespuesta,
  type ValidacionRespuesta,
} from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { sembrarUsuarios } from '../../../db/scripts/sembrar.ts';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';
import { aislarOutbox } from './outbox-aislado.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

const LUIS = 'luis.perez@demo.local'; // Admin de demo
const PEDRO = 'pedro.soto@demo.local'; // Editor
const CARLA = 'carla.munoz@demo.local'; // Lector

type Fila = Record<string, unknown>;

describe('Usuarios y login simulado contra Spanner (emulador, base temporal)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;
  let contador = 0;
  const http = () => request(app.getHttpServer());
  const nuevoCorreo = (): string => `Prueba.${contador++}@Demo.local`;

  const emitir = (correo: string) => http().post('/api/v1/dev/token').send({ correo });
  const tokenDe = async (correo: string): Promise<string> => {
    const res = await emitir(correo);
    expect(res.status).toBe(200);
    return (res.body as { token: string }).token;
  };
  const pedir = async (correo: string, metodo: 'get' | 'post' | 'patch', ruta: string, cuerpo?: object) => {
    const agente = http();
    const r = agente[metodo](`/api/v1/usuarios${ruta}`).set('Authorization', `Bearer ${await tokenDe(correo)}`);
    return cuerpo === undefined ? r : r.send(cuerpo);
  };
  const crear = async (extra: Record<string, unknown> = {}) => {
    const res = await pedir(LUIS, 'post', '', {
      correo: nuevoCorreo(),
      nombre: 'Persona de prueba',
      rol: 'Editor',
      ...extra,
    });
    expect(res.status).toBe(201);
    return (res.body as UsuarioEscrituraRespuesta).usuario;
  };
  const auditoriaDe = (id: string): Promise<Fila[]> =>
    spanner.consultar<Fila>(`SELECT * FROM mantenedor_config.auditoria WHERE entidad_id = @id ORDER BY commit_ts, id`, {
      id,
    });
  const instantanea = async (): Promise<string> => {
    const resultado: Record<string, Fila[]> = {};
    for (const t of ['usuario', 'auditoria', 'lote_cambio']) {
      resultado[t] = await spanner.consultar(`SELECT * FROM mantenedor_config.${t} ORDER BY 1`);
    }
    return JSON.stringify(resultado);
  };

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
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

  describe('seed', () => {
    it('carga los usuarios iniciales y los 4 de demo, activos, y es idempotente', async () => {
      expect(await sembrarUsuarios(base.database)).toBe(0);
      const res = await pedir(LUIS, 'get', '');
      expect(res.status).toBe(200);
      const { items } = res.body as UsuariosRespuesta;
      const demo = items.filter((u) => USUARIOS_DEMO.some((d) => d.correo === u.correo));
      expect(demo).toHaveLength(4);
      expect(demo.every((u) => u.activo && u.version === 1 && u.actualizadoPor === 'carga-inicial')).toBe(true);
      expect(demo.find((u) => u.correo === LUIS)).toMatchObject({ nombre: 'Luis Pérez', rol: 'Admin' });
      const iniciales = items.filter((u) => USUARIOS_INICIALES.some((d) => d.correo === u.correo));
      expect(iniciales).toHaveLength(USUARIOS_INICIALES.length);
      expect(iniciales.every((u) => u.activo && u.version === 1 && u.actualizadoPor === 'carga-inicial')).toBe(true);
    });
  });

  describe('permisos', () => {
    it('Editor y Lector reciben 403 en cada verbo y no se escribe nada; sin sesión 401', async () => {
      const ficha = await crear();
      const antes = await instantanea();
      for (const correo of [PEDRO, CARLA]) {
        const respuestas = [
          await pedir(correo, 'get', ''),
          await pedir(correo, 'post', '', { correo: nuevoCorreo(), nombre: 'X', rol: 'Lector' }),
          await pedir(correo, 'patch', `/${ficha.id}`, { version: 1, nombre: 'Otro' }),
        ];
        for (const res of respuestas) {
          expect(res.status).toBe(403);
          expect((res.body as { code: string }).code).toBe('SIN_PERMISO');
        }
      }
      expect(await instantanea()).toBe(antes);
      await http().get('/api/v1/usuarios').expect(401);
    });
  });

  describe('crear y editar (Admin)', () => {
    it('crea con el correo en minúsculas y audita en la misma transacción (lote + auditoría, sección usuarios)', async () => {
      const correo = nuevoCorreo();
      const res = await pedir(LUIS, 'post', '', { correo, nombre: '  Con espacios ', rol: 'Lector' });
      expect(res.status).toBe(201);
      const { usuario, loteId } = res.body as UsuarioEscrituraRespuesta;
      expect(usuario).toMatchObject({
        correo: correo.toLowerCase(),
        nombre: 'Con espacios',
        rol: 'Lector',
        activo: true,
        version: 1,
        actualizadoPor: LUIS,
      });
      const [lote] = await spanner.consultar<Fila>(`SELECT * FROM mantenedor_config.lote_cambio WHERE id = @loteId`, {
        loteId,
      });
      expect(lote).toMatchObject({ usuario: LUIS, rol: 'Admin', cantidad: 1 });
      const auditoria = await auditoriaDe(usuario.id);
      expect(auditoria).toHaveLength(1);
      expect(auditoria[0]).toMatchObject({
        lote_id: loteId,
        entidad: 'usuario',
        seccion: 'usuarios',
        accion: 'crear',
        antes: null,
        usuario: LUIS,
      });
      expect(auditoria[0]?.['despues']).toMatchObject({ correo: correo.toLowerCase(), rol: 'Lector', activo: true });
    });

    it('edita nombre y rol; desactiva y reactiva; sube la versión y audita antes y después', async () => {
      const u = await crear();
      const ed = await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, nombre: 'Nombre nuevo', rol: 'Lector' });
      expect(ed.status).toBe(200);
      expect((ed.body as UsuarioEscrituraRespuesta).usuario).toMatchObject({
        nombre: 'Nombre nuevo',
        rol: 'Lector',
        version: 2,
      });
      await pedir(LUIS, 'patch', `/${u.id}`, { version: 2, activo: false }).then((r) => expect(r.status).toBe(200));
      await pedir(LUIS, 'patch', `/${u.id}`, { version: 3, activo: true }).then((r) => expect(r.status).toBe(200));
      const auditoria = await auditoriaDe(u.id);
      expect(auditoria.map((a) => a['accion'])).toEqual(['crear', 'editar', 'desactivar', 'activar']);
      expect(auditoria[1]?.['antes']).toMatchObject({ nombre: 'Persona de prueba', rol: 'Editor' });
      expect(auditoria[1]?.['despues']).toMatchObject({ nombre: 'Nombre nuevo', rol: 'Lector' });
      expect(Number(auditoria[3]?.['version'])).toBe(4);
    });

    it('campos inválidos y PATCH sin cambios o sin versión dan 400 sin escribir; inexistente 404', async () => {
      const u = await crear();
      const antes = await instantanea();
      const malos = [
        await pedir(LUIS, 'post', '', { correo: 'no-es-correo', nombre: 'X', rol: 'Lector' }),
        await pedir(LUIS, 'post', '', { correo: nuevoCorreo(), nombre: '  ', rol: 'Lector' }),
        await pedir(LUIS, 'post', '', { correo: nuevoCorreo(), nombre: 'X', rol: 'SuperAdmin' }),
        await pedir(LUIS, 'patch', `/${u.id}`, { nombre: 'Sin versión' }),
        await pedir(LUIS, 'patch', `/${u.id}`, { version: 1 }),
        await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, nombre: u.nombre }),
      ];
      for (const res of malos) {
        expect(res.status).toBe(400);
        expect((res.body as ValidacionRespuesta).code).toBe('VALIDACION');
      }
      expect(await instantanea()).toBe(antes);
      expect((await pedir(LUIS, 'patch', '/no-existe', { version: 1, nombre: 'X' })).status).toBe(404);
    });
  });

  describe('409', () => {
    it('correo duplicado (aun con otras mayúsculas) no escribe nada', async () => {
      const u = await crear();
      const antes = await instantanea();
      for (const correo of [u.correo, u.correo.toUpperCase(), LUIS]) {
        const res = await pedir(LUIS, 'post', '', { correo, nombre: 'Repetido', rol: 'Lector' });
        expect(res.status).toBe(409);
        expect((res.body as { code: string }).code).toBe('CORREO_DUPLICADO');
      }
      expect(await instantanea()).toBe(antes);
    });

    it('versión desactualizada: 409 con el usuario del servidor y sin escrituras parciales', async () => {
      const u = await crear();
      await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, nombre: 'Primero' }).then((r) => expect(r.status).toBe(200));
      const antes = await instantanea();
      const res = await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, nombre: 'Segundo' });
      expect(res.status).toBe(409);
      const cuerpo = res.body as ConflictoUsuarioRespuesta;
      expect(cuerpo.code).toBe('CONFLICTO');
      expect(cuerpo.servidor).toMatchObject({ id: u.id, nombre: 'Primero', version: 2 });
      expect(await instantanea()).toBe(antes);
    });

    it('último Admin activo: no se puede desactivar ni quitarle el rol; con otro Admin sí', async () => {
      const lista = (await pedir(LUIS, 'get', '')).body as UsuariosRespuesta;
      const luis = lista.items.find((u) => u.correo === LUIS);
      expect(luis).toBeDefined();
      // Los usuarios iniciales traen 3 Admin: se desactivan aquí para que Luis sea el único activo (se restauran al final).
      const inicialesAdmin = USUARIOS_INICIALES.filter((u) => u.rol === 'Admin').map((u) => u.correo);
      const fijarActivo = async (activo: boolean) =>
        base.database.runTransactionAsync(async (tx) => {
          await tx.runUpdate({
            sql: 'UPDATE mantenedor_config.usuario SET activo = @activo WHERE correo IN UNNEST(@correos)',
            params: { activo, correos: inicialesAdmin },
          });
          await tx.commit();
        });
      await fijarActivo(false);
      try {
        await ultimoAdmin(luis);
      } finally {
        await fijarActivo(true);
      }
    });

    const ultimoAdmin = async (luis: { id: string; version: number } | undefined) => {
      const antes = await instantanea();
      for (const cambio of [{ activo: false }, { rol: 'Editor' }]) {
        const res = await pedir(LUIS, 'patch', `/${luis?.id}`, { version: luis?.version, ...cambio });
        expect(res.status).toBe(409);
        expect((res.body as { code: string; message: string }).code).toBe('ULTIMO_ADMIN');
        expect((res.body as { message: string }).message).toContain('administrador');
      }
      expect(await instantanea()).toBe(antes);

      const otro = await crear({ rol: 'Admin' });
      // Con dos Admin, Luis se puede degradar.
      const ok = await pedir(otro.correo, 'patch', `/${luis?.id}`, { version: luis?.version, rol: 'Editor' });
      expect(ok.status).toBe(200);
      // Ahora `otro` es el último: tampoco puede desactivarse a sí mismo.
      const ultimo = await pedir(otro.correo, 'patch', `/${otro.id}`, { version: 1, activo: false });
      expect(ultimo.status).toBe(409);
      // Se restaura el estado para el resto de la suite.
      const luisAhora = (await pedir(otro.correo, 'get', '')).body as UsuariosRespuesta;
      const v = luisAhora.items.find((u) => u.correo === LUIS)?.version;
      await pedir(otro.correo, 'patch', `/${luis?.id}`, { version: v, rol: 'Admin' }).then((r) =>
        expect(r.status).toBe(200),
      );
    };
  });

  describe('POST /dev/token', () => {
    it('registrado → 200 con token (el correo se normaliza)', async () => {
      const u = await crear({ nombre: 'Registrada' });
      expect((await emitir(`  ${u.correo.toUpperCase()} `)).status).toBe(200);
    });

    it('no registrado → 400 «Este correo no está registrado»', async () => {
      const res = await emitir('nadie@demo.local');
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'VALIDACION', message: 'Este correo no está registrado' });
    });

    it('inactivo → 400 con el mismo mensaje', async () => {
      const u = await crear();
      await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, activo: false }).then((r) => expect(r.status).toBe(200));
      const res = await emitir(u.correo);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ message: 'Este correo no está registrado' });
    });
  });

  describe('revalidación en cada request', () => {
    it('un usuario desactivado después de recibir el token obtiene 401 de inmediato', async () => {
      const u = await crear();
      const token = await tokenDe(u.correo);
      await http().get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
      await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, activo: false }).then((r) => expect(r.status).toBe(200));
      const res = await http().get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ code: 'NO_AUTENTICADO' });
    });

    it('el cambio de rol aplica al instante: el Editor ascendido a Admin entra a /usuarios con el mismo token', async () => {
      const u = await crear({ rol: 'Editor' });
      const token = await tokenDe(u.correo);
      await http().get('/api/v1/usuarios').set('Authorization', `Bearer ${token}`).expect(403);
      await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, rol: 'Admin' }).then((r) => expect(r.status).toBe(200));
      await http().get('/api/v1/usuarios').set('Authorization', `Bearer ${token}`).expect(200);
      const me = await http().get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      expect(me.body).toMatchObject({ rol: 'Admin' });
    });
  });

  describe('registro de actividad', () => {
    it('GET /actividad muestra el nombre del usuario (no su UUID) en las entradas de la sección usuarios', async () => {
      const u = await crear({ nombre: 'Persona para actividad' });
      await pedir(LUIS, 'patch', `/${u.id}`, { version: 1, activo: false });

      const res = await http()
        .get('/api/v1/actividad?seccion=usuarios&q=persona%20para%20actividad&tamano=50')
        .set('Authorization', `Bearer ${await tokenDe(CARLA)}`);
      expect(res.status).toBe(200);
      const items = (res.body as { items: { entidadId: string | null; nombre: string; detalle: string }[] }).items;
      const mios = items.filter((e) => e.entidadId === u.id);
      expect(mios.map((e) => e.detalle).sort()).toEqual([
        'Persona para actividad: Creada',
        'Persona para actividad: Desactivada',
      ]);
      expect(mios.every((e) => e.nombre === 'Persona para actividad')).toBe(true);
    });
  });

  describe('base de datos', () => {
    it('el índice único y los CHECK se cumplen aunque se salte la API', async () => {
      const insertar = (id: string, correo: string, rol = 'Lector') =>
        spanner.database.runTransactionAsync(async (tx) => {
          await tx.runUpdate({
            sql: `INSERT INTO mantenedor_config.usuario (id, correo, nombre, rol, activo, version, creado_en, actualizado_en, actualizado_por)
                  VALUES (@id, @correo, 'x', @rol, true, 1, PENDING_COMMIT_TIMESTAMP(), PENDING_COMMIT_TIMESTAMP(), 'prueba')`,
            params: { id, correo, rol },
          });
          await tx.commit();
        });
      await expect(insertar('dup-1', LUIS)).rejects.toThrow(/already exists|ALREADY_EXISTS/i);
      await expect(insertar('rol-1', 'rol.malo@demo.local', 'Otro')).rejects.toThrow();
      await expect(insertar('may-1', 'Mayuscula@demo.local')).rejects.toThrow();
    });
  });
});

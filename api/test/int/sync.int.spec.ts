import type { INestApplication } from '@nestjs/common';
import { SyncRespuestaSchema, type GuardarCambiosRespuesta, type SyncRespuesta } from '@originacion/contracts';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { Reloj } from '../../src/common/reloj.js';
import { SPANNER_CONFIG } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';
import { aislarOutbox } from './outbox-aislado.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

// Fuera de la ventana de bloqueo (12:30 en Santiago), para que los guardados no respondan 423.
const FUERA_DE_VENTANA = new Date('2026-11-10T15:30:00.000Z');

const PEDRO = 'pedro.soto@demo.local'; // Editor
const CARLA = 'carla.munoz@demo.local'; // Lector

describe('GET /configuracion/cambios contra Spanner (emulador, base temporal con seed)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  const tokens = new Map<string, string>();

  const token = async (correo: string): Promise<string> => {
    let t = tokens.get(correo);
    if (t === undefined) {
      const res = await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo });
      t = (res.body as { token: string }).token;
      tokens.set(correo, t);
    }
    return t;
  };
  const sincronizar = async (desde: string, correo: string = CARLA) =>
    request(app.getHttpServer())
      .get('/api/v1/configuracion/cambios')
      .query({ desde })
      .set('Authorization', `Bearer ${await token(correo)}`);
  const versionActual = async (): Promise<number> => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/configuracion')
      .set('Authorization', `Bearer ${await token(CARLA)}`);
    return (res.body as { configVersion: number }).configVersion;
  };
  const guardar = async (correo: string, cuerpo: unknown) =>
    request(app.getHttpServer())
      .post('/api/v1/configuracion/cambios')
      .set('Authorization', `Bearer ${await token(correo)}`)
      .send(cuerpo as object);
  const versionDe = async (id: string): Promise<number> => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/configuracion')
      .set('Authorization', `Bearer ${await token(CARLA)}`);
    const encontrado = (res.body as { items: { id: string; version: number }[] }).items.find((i) => i.id === id);
    if (encontrado === undefined) throw new Error(`No existe el ítem ${id}`);
    return encontrado.version;
  };

  let base0 = 0; // configVersion antes del primer lote
  let lote1: GuardarCambiosRespuesta;

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .overrideProvider(Reloj)
      .useValue({ ahora: () => FUERA_DE_VENTANA })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();

    base0 = await versionActual();
    const res = await guardar(PEDRO, {
      comentario: 'Lote de sincronización',
      cambios: [
        { id: 'r_renta_min', version: await versionDe('r_renta_min'), data: { on: true, value: 2300000 } },
        { id: 'p_full', version: await versionDe('p_full'), data: { value: '2026-08-01' } },
      ],
    });
    expect(res.status).toBe(200);
    lote1 = res.body as GuardarCambiosRespuesta;
  });

  afterAll(async () => {
    await app?.close();
    await base?.borrar();
  });

  it('tras un guardado de 2 ítems, desde=versionAnterior devuelve solo esos 2 ítems con sus nuevas versiones', async () => {
    const res = await sincronizar(String(base0));

    expect(res.status).toBe(200);
    const cuerpo: SyncRespuesta = SyncRespuestaSchema.parse(res.body);
    expect(cuerpo.configVersion).toBe(lote1.configVersion);
    expect(cuerpo.items.map((i) => [i.id, i.version]).sort()).toEqual([
      ['p_full', 2],
      ['r_renta_min', 2],
    ]);
    expect(cuerpo.items.find((i) => i.id === 'r_renta_min')?.data).toEqual({ on: true, value: 2300000 });
  });

  it('desde=versionActual devuelve lista vacía con la configVersion actual', async () => {
    const actual = await versionActual();
    const res = await sincronizar(String(actual));

    expect(res.status).toBe(200);
    const cuerpo = SyncRespuestaSchema.parse(res.body);
    expect(cuerpo.items).toEqual([]);
    expect(cuerpo.configVersion).toBe(actual);
  });

  it('tras dos guardados, desde=0 devuelve la unión de ítems cambiados sin duplicados', async () => {
    const segundo = await guardar(PEDRO, {
      cambios: [{ id: 'p_full', version: await versionDe('p_full'), data: { value: '2026-09-01' } }],
    });
    expect(segundo.status).toBe(200);

    const res = await sincronizar('0');

    expect(res.status).toBe(200);
    const cuerpo = SyncRespuestaSchema.parse(res.body);
    const ids = cuerpo.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(['r_renta_min', 'p_full']));
    expect(cuerpo.items.find((i) => i.id === 'p_full')?.version).toBe(3);
  });

  it('desde inválido (negativo, no numérico o ausente) responde 400 VALIDACION', async () => {
    for (const desde of ['-1', 'abc', '1.5']) {
      const res = await sincronizar(desde);
      expect(res.status).toBe(400);
      expect((res.body as { code: string }).code).toBe('VALIDACION');
    }
    const sinParametro = await request(app.getHttpServer())
      .get('/api/v1/configuracion/cambios')
      .set('Authorization', `Bearer ${await token(CARLA)}`);
    expect(sinParametro.status).toBe(400);
    expect((sinParametro.body as { code: string }).code).toBe('VALIDACION');
  });

  it('sin token responde 401', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/configuracion/cambios').query({ desde: '0' });
    expect(res.status).toBe(401);
  });

  it('el Lector puede leer la sincronización', async () => {
    const res = await sincronizar('0', CARLA);
    expect(res.status).toBe(200);
    expect(SyncRespuestaSchema.safeParse(res.body).success).toBe(true);
  });
});

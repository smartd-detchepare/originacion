import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { Reloj } from '../../src/common/reloj.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

/** Reloj controlable: el test avanza el tiempo sin esperar. */
class RelojFalso extends Reloj {
  constructor(private hora: Date) {
    super();
  }
  ahora(): Date {
    return new Date(this.hora.getTime());
  }
  avanzar(ms: number): void {
    this.hora = new Date(this.hora.getTime() + ms);
  }
}

const PEDRO = 'pedro.soto@demo.local';
const CARLA = 'carla.munoz@demo.local'; // Lector

describe('Presencia contra Spanner (emulador, base temporal)', () => {
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;
  const reloj = new RelojFalso(new Date('2026-11-10T15:00:00.000Z'));

  const tokenDe = async (correo: string): Promise<string> => {
    const res = await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo });
    expect(res.status).toBe(200);
    return (res.body as { token: string }).token;
  };
  const latir = async (correo: string): Promise<void> => {
    await request(app.getHttpServer())
      .put('/api/v1/presencia')
      .set('Authorization', `Bearer ${await tokenDe(correo)}`)
      .expect(204);
  };
  const salir = async (correo: string): Promise<void> => {
    await request(app.getHttpServer())
      .delete('/api/v1/presencia')
      .set('Authorization', `Bearer ${await tokenDe(correo)}`)
      .expect(204);
  };
  const conectados = async (): Promise<string[]> => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/presencia')
      .set('Authorization', `Bearer ${await tokenDe(PEDRO)}`)
      .expect(200);
    return (res.body as { usuario: string }[]).map((p) => p.usuario).sort();
  };

  beforeAll(async () => {
    base = await crearBaseTemporal();
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .overrideProvider(Reloj)
      .useValue(reloj)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    spanner = app.get(SpannerService);
  });

  beforeEach(async () => {
    await spanner.runInTransaction((tx) =>
      tx.ejecutar('DELETE FROM mantenedor_config.presencia WHERE usuario IS NOT NULL'),
    );
  });

  afterAll(async () => {
    await app?.close();
    await base?.borrar();
  });

  it('dos usuarios con latido aparecen en GET', async () => {
    await latir(PEDRO);
    await latir(CARLA);
    expect(await conectados()).toEqual([CARLA, PEDRO]);
  });

  it('tras DELETE, el usuario desaparece al instante', async () => {
    await latir(PEDRO);
    await latir(CARLA);
    await salir(CARLA);
    expect(await conectados()).toEqual([PEDRO]);
  });

  it('un latido de hace más de 75 s no aparece; uno de hace menos sí', async () => {
    await latir(CARLA);
    reloj.avanzar(74_000);
    await latir(PEDRO);
    reloj.avanzar(2_000); // CARLA: 76 s; PEDRO: 2 s
    expect(await conectados()).toEqual([PEDRO]);
    reloj.avanzar(-76_000); // vuelve a la hora base para el resto de las pruebas
  });

  it('un nuevo latido vuelve a conectar al usuario', async () => {
    await latir(CARLA);
    reloj.avanzar(80_000);
    expect(await conectados()).toEqual([]);
    await latir(CARLA);
    expect(await conectados()).toEqual([CARLA]);
    reloj.avanzar(-80_000);
  });

  it('sin token responde 401', async () => {
    await request(app.getHttpServer()).put('/api/v1/presencia').expect(401);
    await request(app.getHttpServer()).delete('/api/v1/presencia').expect(401);
    await request(app.getHttpServer()).get('/api/v1/presencia').expect(401);
  });

  it('un Lector también puede dar latido', async () => {
    await latir(CARLA);
    expect(await conectados()).toEqual([CARLA]);
  });
});

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { Reloj } from '../../src/common/reloj.js';
import { Notificador } from '../../src/notificaciones/notificador.js';
import { NotificacionesModule } from '../../src/notificaciones/notificaciones.module.js';
import { NotificacionesRepository } from '../../src/notificaciones/notificaciones.repository.js';
import { OutboxLocalNotificador } from '../../src/notificaciones/outbox-local.notificador.js';
import { TarjetaLoteService } from '../../src/notificaciones/tarjeta-lote.service.js';
import { TeamsWebhookNotificador } from '../../src/notificaciones/teams-webhook.notificador.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';
import { aislarOutbox } from './outbox-aislado.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
import { vi } from 'vitest';
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
  process.env['TEAMS_WEBHOOK_URL'] = '';
});

const RUT = '154328769';
const FUERA_DE_VENTANA = new Date('2026-11-10T15:30:00.000Z'); // 12:30 en Santiago

describe('notificador contra Spanner (emulador, base temporal con seed)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;
  let teams: Server;
  const recibidos: string[] = [];
  let dir: string;

  const guardar = async (cambios: unknown, comentario: string): Promise<string> => {
    const token = (
      await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo: 'ana.rojas@demo.local' })
    ).body as { token: string };
    const cfg = (
      await request(app.getHttpServer()).get('/api/v1/configuracion').set('Authorization', `Bearer ${token.token}`)
    ).body as { items: { id: string; version: number; data: Record<string, unknown> }[] };
    const r = cambios as (items: typeof cfg.items) => unknown;
    const res = await request(app.getHttpServer())
      .post('/api/v1/configuracion/cambios')
      .set('Authorization', `Bearer ${token.token}`)
      .send({ cambios: r(cfg.items), comentario });
    expect(res.status).toBe(200);
    return (res.body as { loteId: string }).loteId;
  };

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    dir = await mkdtemp(join(tmpdir(), 'notif-int-'));
    teams = createServer((req, res) => {
      let c = '';
      req.on('data', (d: Buffer) => (c += d.toString()));
      req.on('end', () => {
        recibidos.push(c);
        res.statusCode = recibidos.length === 1 ? 500 : 200; // el 2.º intento responde 200
        res.end();
      });
    });
    await new Promise<void>((ok) => teams.listen(0, '127.0.0.1', ok));
    const modulo = await Test.createTestingModule({ imports: [AppModule, NotificacionesModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .overrideProvider(Reloj)
      .useValue({ ahora: () => FUERA_DE_VENTANA })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    spanner = app.get(SpannerService);
  });

  afterAll(async () => {
    await app?.close();
    teams?.closeAllConnections();
    await new Promise<void>((ok) => teams.close(() => ok()));
    await rm(dir, { recursive: true, force: true });
    await base?.borrar();
  });

  it('sin TEAMS_WEBHOOK_URL el módulo entrega el outbox local', () => {
    expect(app.select(NotificacionesModule).get(Notificador)).toBeInstanceOf(OutboxLocalNotificador);
  });

  it('lee el lote real, escribe el outbox y envía a Teams marcando notificado_en en el 2.º intento', async () => {
    const loteId = await guardar((items: { id: string; version: number; data: Record<string, unknown> }[]) => {
      const i = items.find((x) => x.id === 'r_renta_min');
      return [{ id: 'r_renta_min', version: i?.version, data: { ...i?.data, value: 2300000 } }];
    }, `Revisado con el cliente 12.345.678-5`);
    const repo = app.select(NotificacionesModule).get(NotificacionesRepository);
    const tarjetas = app.select(NotificacionesModule).get(TarjetaLoteService);

    // outbox
    const ruta = join(dir, 'tmp', 'teams-outbox.jsonl');
    await new OutboxLocalNotificador(tarjetas, ruta, 'http://localhost:4200').notificarLote(loteId);
    const linea = JSON.parse((await readFile(ruta, 'utf8')).trim()) as { loteId: string };
    const texto = JSON.stringify(linea);
    expect(linea.loteId).toBe(loteId);
    expect(texto).toContain('Ana Rojas');
    expect(texto).toContain('$2.300.000');
    expect(texto).toContain('12.');
    expect(texto).not.toContain('345.678');
    const [antes] = await spanner.consultar<{ notificado_en: unknown }>(
      'SELECT notificado_en FROM mantenedor_config.lote_cambio WHERE id = @loteId',
      { loteId },
    );
    expect(antes?.notificado_en).toBeNull(); // el outbox local no marca

    // Teams: 500 y luego 200
    const url = `http://127.0.0.1:${(teams.address() as AddressInfo).port}/hook`;
    const esperas: number[] = [];
    await new TeamsWebhookNotificador(tarjetas, repo, url, 'http://localhost:4200', {
      intentos: 3,
      esperaBaseMs: 1,
      timeoutMs: 5000,
      dormir: async (ms) => void esperas.push(ms),
    }).notificarLote(loteId);
    expect(recibidos).toHaveLength(2);
    expect(esperas).toEqual([1]);
    const [despues] = await spanner.consultar<{ notificado_en: unknown }>(
      'SELECT notificado_en FROM mantenedor_config.lote_cambio WHERE id = @loteId',
      { loteId },
    );
    expect(despues?.notificado_en).not.toBeNull();
  });

  it('una excepción por RUT sale enmascarada (el RUT solo vive en auditoria.entidad_id)', async () => {
    const loteId = 'lote-excepcion-prueba';
    await spanner.database.runTransactionAsync(async (tx) => {
      await tx.runUpdate({
        sql: `INSERT INTO mantenedor_config.lote_cambio (id, config_version, usuario, usuario_nombre, rol, comentario, cantidad, notificado_en, commit_ts)
              VALUES (@loteId, 99, 'ana.rojas@demo.local', 'Ana Rojas', 'Editor', NULL, 1, NULL, PENDING_COMMIT_TIMESTAMP())`,
        params: { loteId },
      });
      await tx.runUpdate({
        sql: `INSERT INTO mantenedor_config.auditoria (id, lote_id, entidad, entidad_id, seccion, accion, antes, despues, version,
                usuario, usuario_nombre, rol, comentario, sobrescribio, commit_ts)
              VALUES ('aud-exc-1', @loteId, 'excepcion_rut', @rut, 'excepciones', 'crear', NULL,
                PARSE_JSON('{"tipo":"SIEMPRE","motivo":"x","vigenteHasta":null}'), 1,
                'ana.rojas@demo.local', 'Ana Rojas', 'Editor', NULL, NULL, PENDING_COMMIT_TIMESTAMP())`,
        params: { loteId, rut: RUT },
      });
      await tx.commit();
    });
    const tarjetas = app.select(NotificacionesModule).get(TarjetaLoteService);
    const mensaje = JSON.stringify(await tarjetas.armar(loteId, 'http://localhost:4200'));
    expect(mensaje).toContain('15.');
    expect(mensaje).toContain('Siempre a Experian');
    expect(mensaje).not.toContain(RUT);
    expect(mensaje).not.toContain('432');
  });
});

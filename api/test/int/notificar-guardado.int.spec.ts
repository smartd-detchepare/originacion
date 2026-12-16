import { readFile } from 'node:fs/promises';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { normRut, type ConfiguracionRespuesta, type ItemConfig } from '@originacion/contracts';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { Reloj } from '../../src/common/reloj.js';
import { Notificador } from '../../src/notificaciones/notificador.js';
import { NotificacionesModule, RUTA_OUTBOX } from '../../src/notificaciones/notificaciones.module.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';
import { aislarOutbox } from './outbox-aislado.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
  process.env['TEAMS_WEBHOOK_URL'] = ''; // outbox local
  process.env['FEATURE_EXCEPCIONES'] = 'true';
});

// Bloqueo por defecto 23:00 a 04:00 (America/Santiago, verano = UTC-3): 12:30 queda fuera de la ventana.
const FUERA_DE_VENTANA = new Date('2026-11-10T15:30:00.000Z');
const DENTRO_DE_VENTANA = new Date('2026-11-11T02:30:00.000Z'); // 23:30 del 10-nov

const PEDRO = 'pedro.soto@demo.local'; // Editor
const ANA = 'ana.rojas@demo.local'; // Editor
const CARLA = 'carla.munoz@demo.local'; // Lector

/** RUT válido (módulo 11) para un cuerpo numérico dado. */
function rutDe(cuerpo: number): string {
  for (const dv of '0123456789K') {
    const r = normRut(`${cuerpo}-${dv}`);
    if (r !== null) return r;
  }
  throw new Error('imposible');
}

describe('notificación tras cada guardado (outbox local, emulador)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;
  const tokens = new Map<string, string>();
  let siguiente = 12_000_000;
  let ahora = FUERA_DE_VENTANA;

  const token = async (correo: string): Promise<string> => {
    let t = tokens.get(correo);
    if (t === undefined) {
      const res = await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo });
      t = (res.body as { token: string }).token;
      tokens.set(correo, t);
    }
    return t;
  };
  const item = async (id: string): Promise<ItemConfig> => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/configuracion')
      .set('Authorization', `Bearer ${await token(CARLA)}`);
    const encontrado = (res.body as ConfiguracionRespuesta).items.find((i) => i.id === id);
    if (encontrado === undefined) throw new Error(`No existe el ítem ${id}`);
    return encontrado;
  };
  const guardarCambios = async (correo: string, cambios: unknown[], comentario?: string) =>
    request(app.getHttpServer())
      .post('/api/v1/configuracion/cambios')
      .set('Authorization', `Bearer ${await token(correo)}`)
      .send({ cambios, ...(comentario !== undefined ? { comentario } : {}) });
  const guardarExcepciones = async (correo: string, cuerpo: unknown) =>
    request(app.getHttpServer())
      .post('/api/v1/excepciones/cambios')
      .set('Authorization', `Bearer ${await token(correo)}`)
      .send(cuerpo as object);

  /** Espera la línea del lote en el outbox (la escritura corre sin esperar, después de la respuesta). */
  const lineaDelLote = (loteId: string) =>
    vi.waitFor(
      async () => {
        const texto = await readFile(RUTA_OUTBOX, 'utf8').catch(() => '');
        const lineas = texto.split('\n').filter((l) => l.includes(`"loteId":"${loteId}"`));
        expect(lineas).toHaveLength(1);
        return lineas[0] ?? '';
      },
      { timeout: 5000, interval: 50 },
    );

  const notificador = () => app.select(NotificacionesModule).get(Notificador);

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .overrideProvider(Reloj)
      .useValue({ ahora: () => ahora })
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

  describe('camino feliz (outbox local)', () => {
    it('cambios: guardar agrega una línea al outbox con el nombre de quien guardó', async () => {
      const actual = await item('r_renta_min');
      const res = await guardarCambios(ANA, [
        { id: 'r_renta_min', version: actual.version, data: { ...actual.data, value: 2400000 } },
      ]);
      expect(res.status).toBe(200);
      const linea = await lineaDelLote((res.body as { loteId: string }).loteId);
      expect(linea).toContain('Ana Rojas');
    });

    it('proceso: detener el proceso también agrega una línea con quien lo detuvo', async () => {
      const actual = await item('proceso');
      const res = await guardarCambios(PEDRO, [
        { id: 'proceso', version: actual.version, data: { activo: false, hasta: '2026-11-17' } },
      ]);
      expect(res.status).toBe(200);
      const linea = await lineaDelLote((res.body as { loteId: string }).loteId);
      expect(linea).toContain('Pedro Soto');
    });

    it('excepciones: agregar un RUT agrega una línea con quien guardó', async () => {
      const res = await guardarExcepciones(PEDRO, {
        agregar: [{ rut: rutDe(siguiente++), tipo: 'SIEMPRE', motivo: 'Piloto comercial', vigenteHasta: null }],
      });
      expect(res.status).toBe(200);
      const linea = await lineaDelLote((res.body as { loteId: string }).loteId);
      expect(linea).toContain('Pedro Soto');
    });
  });

  describe('si el notificador falla, el guardado responde 200 y queda guardado', () => {
    it('cambios: notificador que rechaza', async () => {
      const spy = vi.spyOn(notificador(), 'notificarLote').mockRejectedValueOnce(new Error('Teams caído'));
      const actual = await item('r_renta_min');
      const res = await guardarCambios(ANA, [
        { id: 'r_renta_min', version: actual.version, data: { ...actual.data, value: 2500000 } },
      ]);
      expect(res.status).toBe(200);
      expect(spy).toHaveBeenCalledWith((res.body as { loteId: string }).loteId);
      expect((await item('r_renta_min')).data).toMatchObject({ value: 2500000 });
    });

    it('cambios: notificador que lanza de forma síncrona', async () => {
      vi.spyOn(notificador(), 'notificarLote').mockImplementationOnce(() => {
        throw new Error('sincrónico');
      });
      const actual = await item('r_renta_min');
      const res = await guardarCambios(ANA, [
        { id: 'r_renta_min', version: actual.version, data: { ...actual.data, value: 2600000 } },
      ]);
      expect(res.status).toBe(200);
      expect((await item('r_renta_min')).data).toMatchObject({ value: 2600000 });
    });

    it('proceso: notificador que rechaza', async () => {
      vi.spyOn(notificador(), 'notificarLote').mockRejectedValueOnce(new Error('Teams caído'));
      const actual = await item('proceso');
      const res = await guardarCambios(PEDRO, [
        { id: 'proceso', version: actual.version, data: { activo: true, hasta: null } },
      ]);
      expect(res.status).toBe(200);
      expect((await item('proceso')).data).toEqual({ activo: true, hasta: null });
    });

    it('excepciones: notificador que rechaza', async () => {
      vi.spyOn(notificador(), 'notificarLote').mockRejectedValueOnce(new Error('Teams caído'));
      const rut = rutDe(siguiente++);
      const res = await guardarExcepciones(PEDRO, {
        agregar: [{ rut, tipo: 'NUNCA', motivo: 'Pidió no recibir ofertas', vigenteHasta: null }],
      });
      expect(res.status).toBe(200);
      const [fila] = await spanner.consultar<{ rut: string }>(
        'SELECT rut FROM mantenedor_config.excepcion_rut WHERE rut = @rut',
        {
          rut,
        },
      );
      expect(fila?.rut).toBe(rut);
    });

    it('excepciones: notificador que lanza de forma síncrona', async () => {
      vi.spyOn(notificador(), 'notificarLote').mockImplementationOnce(() => {
        throw new Error('sincrónico');
      });
      const rut = rutDe(siguiente++);
      const res = await guardarExcepciones(PEDRO, {
        agregar: [{ rut, tipo: 'NUNCA', motivo: 'Pidió no recibir ofertas', vigenteHasta: null }],
      });
      expect(res.status).toBe(200);
      const [fila] = await spanner.consultar<{ rut: string }>(
        'SELECT rut FROM mantenedor_config.excepcion_rut WHERE rut = @rut',
        {
          rut,
        },
      );
      expect(fila?.rut).toBe(rut);
    });
  });

  describe('un guardado rechazado no notifica', () => {
    afterEach(() => {
      ahora = FUERA_DE_VENTANA;
    });

    it('409 por conflicto de versión: no llama a notificarLote', async () => {
      const espia = vi.spyOn(notificador(), 'notificarLote');
      const actual = await item('r_renta_min');
      const res = await guardarCambios(ANA, [
        { id: 'r_renta_min', version: actual.version - 1, data: { ...actual.data, value: 2700000 } },
      ]);
      expect(res.status).toBe(409);
      expect(espia).not.toHaveBeenCalled();
    });

    it('423 por bloqueo horario: no llama a notificarLote (cambios y excepciones)', async () => {
      const espia = vi.spyOn(notificador(), 'notificarLote');
      const actual = await item('r_renta_min');
      ahora = DENTRO_DE_VENTANA;
      const cambios = await guardarCambios(ANA, [
        { id: 'r_renta_min', version: actual.version, data: { ...actual.data, value: 2800000 } },
      ]);
      expect(cambios.status).toBe(423);
      const excepciones = await guardarExcepciones(PEDRO, {
        agregar: [{ rut: rutDe(siguiente++), tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: null }],
      });
      expect(excepciones.status).toBe(423);
      expect(espia).not.toHaveBeenCalled();
    });
  });
});

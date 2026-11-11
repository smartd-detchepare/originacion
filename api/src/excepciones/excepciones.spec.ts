import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { ExcepcionesQuery } from '@originacion/contracts';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configurarApp } from '../app.setup.js';
import type { Reloj } from '../common/reloj.js';
import { ExcepcionesController } from './excepciones.controller.js';
import type { ExcepcionesRepository, FilaExcepcionLeida } from './excepciones.repository.js';
import { ExcepcionesService, estadoDe } from './excepciones.service.js';
import { FeatureExcepcionesGuard } from './feature-excepciones.guard.js';

describe('estadoDe', () => {
  it('vigente hasta el último día inclusive; sin fecha no vence', () => {
    expect(estadoDe(null, '2026-11-10')).toBe('vigente');
    expect(estadoDe('2026-11-10', '2026-11-10')).toBe('vigente');
    expect(estadoDe('2026-11-11', '2026-11-10')).toBe('vigente');
    expect(estadoDe('2026-11-09', '2026-11-10')).toBe('vencida');
  });
});

const fila = (rut: string, vigenteHasta: string | null): FilaExcepcionLeida => ({
  rut,
  tipo: 'SIEMPRE',
  motivo: 'Motivo',
  vigenteHasta,
  version: 1,
  creadoPor: 'ana@demo.local',
  creadoNombre: 'Ana Rojas',
  creadoEn: '2026-11-01T12:00:00.000Z',
  actualizadoPor: 'ana@demo.local',
  actualizadoEn: '2026-11-01T12:00:00.000Z',
});

describe('ExcepcionesService.listar', () => {
  const consulta = (c: Partial<ExcepcionesQuery> = {}): ExcepcionesQuery => ({ pagina: 1, tamano: 25, ...c });

  function servicio(ahora: string, filas: FilaExcepcionLeida[]) {
    const listar = vi.fn().mockResolvedValue({ filas, total: filas.length });
    const repo = { listar } as unknown as ExcepcionesRepository;
    const reloj: Reloj = { ahora: () => new Date(ahora) };
    return {
      listar,
      servicio: new ExcepcionesService(repo, repo, {} as never, {} as never, {} as never, reloj, {} as never),
    };
  }

  it('calcula vigente/vencida con el día de hoy en America/Santiago (no en UTC)', async () => {
    // 11-nov 01:30 UTC = 10-nov 22:30 en Santiago: todavía es 10-nov.
    const { servicio: s } = servicio('2026-11-11T01:30:00.000Z', [
      fila('12345678-5', '2026-11-10'),
      fila('9876543-3', '2026-11-09'),
      fila('15432876-9', null),
    ]);
    const res = await s.listar(consulta());
    expect(res.items.map((i) => i.estado)).toEqual(['vigente', 'vencida', 'vigente']);
    expect(res).toMatchObject({ total: 3, pagina: 1, tamano: 25 });
  });

  it('traduce q a texto y RUT sin puntos ni guion, en minúscula', async () => {
    const { servicio: s, listar } = servicio('2026-11-10T15:00:00.000Z', []);
    await s.listar(consulta({ q: '12.345.678-K', tipo: 'NUNCA', pagina: 2, tamano: 10 }));
    expect(listar).toHaveBeenCalledWith({ tipo: 'NUNCA', texto: '12.345.678-k', rut: '12345678k' }, 2, 10);
    await s.listar(consulta());
    expect(listar).toHaveBeenLastCalledWith({}, 1, 25);
  });
});

describe('FEATURE_EXCEPCIONES en la API', () => {
  let app: INestApplication | undefined;
  const servicioFalso = {
    listar: vi.fn().mockResolvedValue({ items: [], total: 0, pagina: 1, tamano: 25 }),
    guardar: vi.fn(),
  };

  async function crear(activo: boolean): Promise<INestApplication> {
    const modulo = await Test.createTestingModule({
      controllers: [ExcepcionesController],
      providers: [
        FeatureExcepcionesGuard,
        { provide: ExcepcionesService, useValue: servicioFalso },
        { provide: ConfigService, useValue: { get: () => activo } },
      ],
    }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    return app;
  }

  afterEach(async () => {
    await app?.close();
    vi.clearAllMocks();
  });

  it('apagado (por defecto): GET y POST responden 404 y no llegan al servicio', async () => {
    const http = (await crear(false)).getHttpServer();
    const get = await request(http).get('/api/v1/excepciones');
    const post = await request(http).post('/api/v1/excepciones/cambios').send({});
    expect(get.status).toBe(404);
    expect(get.body).toMatchObject({ code: 'NO_ENCONTRADO' });
    expect(post.status).toBe(404);
    expect(servicioFalso.listar).not.toHaveBeenCalled();
    expect(servicioFalso.guardar).not.toHaveBeenCalled();
  });

  it('encendido: GET llega al servicio', async () => {
    const res = await request((await crear(true)).getHttpServer()).get('/api/v1/excepciones?tipo=NUNCA');
    expect(res.status).toBe(200);
    expect(servicioFalso.listar).toHaveBeenCalledWith({ tipo: 'NUNCA', pagina: 1, tamano: 25 });
  });
});

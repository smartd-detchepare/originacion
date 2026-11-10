import type { INestApplication } from '@nestjs/common';
import { ConfiguracionRespuestaSchema, type ConfiguracionRespuesta, type ItemConfig } from '@originacion/contracts';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FILTROS, PARAMETROS, PROCESO } from '../../../db/seed/definiciones.ts';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { Reloj } from '../../src/common/reloj.js';
import { ConfiguracionRepository } from '../../src/configuracion/configuracion.repository.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

const AHORA = new Date('2026-11-10T15:30:00.000Z');

describe('GET /configuracion contra Spanner (emulador, base temporal con seed)', () => {
  let base: BaseTemporal;
  let app: INestApplication;
  let respuesta: ConfiguracionRespuesta;

  const tokenDe = async (correo: string): Promise<string> => {
    const res = await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo });
    expect(res.status).toBe(200);
    return (res.body as { token: string }).token;
  };
  const pedir = async (correo: string) =>
    request(app.getHttpServer())
      .get('/api/v1/configuracion')
      .set('Authorization', `Bearer ${await tokenDe(correo)}`);
  const item = (id: string): ItemConfig => {
    const encontrado = respuesta.items.find((i) => i.id === id);
    if (encontrado === undefined) throw new Error(`No vino el ítem ${id}`);
    return encontrado;
  };
  const delSeccion = (seccion: string) => respuesta.items.filter((i) => i.seccion === seccion);

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .overrideProvider(Reloj)
      .useValue({ ahora: () => AHORA })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    const res = await pedir('pedro.soto@demo.local'); // Admin
    expect(res.status).toBe(200);
    respuesta = res.body as ConfiguracionRespuesta;
  });

  afterAll(async () => {
    await app?.close();
    await base?.borrar();
  });

  it('la respuesta valida con el esquema de contracts', () => {
    expect(ConfiguracionRespuestaSchema.safeParse(respuesta).success).toBe(true);
  });

  it('trae 30 restricciones, 125 novedades, 3 parámetros y el proceso, en ese orden', () => {
    expect(respuesta.items).toHaveLength(30 + 125 + 3 + 1);
    expect(delSeccion('restricciones')).toHaveLength(30);
    expect(delSeccion('novedades')).toHaveLength(125);
    expect(delSeccion('parametros')).toHaveLength(3);
    expect(delSeccion('proceso')).toHaveLength(1);
    const esperado = [
      ...FILTROS.filter((f) => f.etapa === 'RESTRICCION').map((f) => f.id),
      ...FILTROS.filter((f) => f.etapa === 'NOVEDAD').map((f) => f.id),
      ...PARAMETROS.map((p) => p.id),
      PROCESO.id,
    ];
    // Cada sección sale por `orden`, que en el seed es la posición en el arreglo.
    expect(respuesta.items.map((i) => i.id)).toEqual(esperado);
  });

  it('cantidad de ítems por tipo y por grupo igual a la del seed', () => {
    const contar = (valores: string[]) => {
      const conteo: Record<string, number> = {};
      for (const v of valores) conteo[v] = (conteo[v] ?? 0) + 1;
      return conteo;
    };
    for (const [seccion, etapa] of [
      ['restricciones', 'RESTRICCION'],
      ['novedades', 'NOVEDAD'],
    ] as const) {
      const semilla = FILTROS.filter((f) => f.etapa === etapa);
      expect(contar(delSeccion(seccion).map((i) => i.tipo))).toEqual(contar(semilla.map((f) => f.tipo)));
      expect(contar(delSeccion(seccion).map((i) => i.grupo ?? ''))).toEqual(contar(semilla.map((f) => f.grupo)));
    }
    expect(delSeccion('restricciones').filter((i) => i.tipo === 'window')).toHaveLength(19);
  });

  it('cada filtro trae data = {on: activo, ...valor}, definición, nombre y códigos del seed', () => {
    for (const f of FILTROS) {
      expect(item(f.id)).toMatchObject({
        seccion: f.etapa === 'RESTRICCION' ? 'restricciones' : 'novedades',
        grupo: f.grupo,
        nombre: f.nombre,
        codigos: f.codigos,
        tipo: f.tipo,
        definicion: f.definicion,
        orden: f.orden,
        data: { on: f.activo, ...f.valor },
      });
    }
  });

  it('valores por defecto de ítems de cada tipo', () => {
    expect(item('r_renta_min')).toMatchObject({ tipo: 'slider', data: { on: true, value: 2200000 } });
    const ventanas = delSeccion('restricciones').filter((i) => i.tipo === 'window');
    expect(ventanas.length).toBeGreaterThan(0);
    for (const v of ventanas) expect(v.data).toMatchObject({ on: expect.any(Boolean), meses: expect.any(Number) });
    const banderas = delSeccion('restricciones').filter((i) => i.tipo === 'flag');
    expect(banderas).toHaveLength(6);
    for (const b of banderas) expect(b.data).toEqual({ on: expect.any(Boolean), value: expect.any(Boolean) });
    expect(delSeccion('restricciones').find((i) => i.tipo === 'range')?.data).toEqual({
      on: expect.any(Boolean),
      value: [expect.any(Number), expect.any(Number)],
    });
    const rangos = delSeccion('novedades').filter((i) => i.tipo === 'rango');
    expect(rangos).toHaveLength(5);
    for (const r of rangos) expect(r.data).toMatchObject({ on: expect.any(Boolean), monto: expect.any(Number) });
    const literales = delSeccion('novedades').filter((i) => i.tipo === 'literal');
    expect(literales).toHaveLength(120);
    for (const l of literales) expect(Object.keys(l.data)).toEqual(['on']);
  });

  it('parámetros y proceso con sus valores por defecto (sin `on`)', () => {
    expect(item('p_full')).toMatchObject({ seccion: 'parametros', grupo: null, data: { value: '2026-07-20' } });
    expect(item('p_ventana')).toMatchObject({ tipo: 'range', data: { value: [2, 17] } });
    expect(item('p_bloqueo')).toMatchObject({ tipo: 'lockwin', data: { value: [23, 4] } });
    expect(item('proceso')).toMatchObject({
      seccion: 'proceso',
      grupo: null,
      tipo: 'proceso',
      data: { activo: true, hasta: null },
    });
  });

  it('versión 1, autoría de la carga inicial, configVersion y hora del servidor', () => {
    for (const i of respuesta.items) {
      expect(i.version).toBe(1);
      expect(i.por).toBe('carga-inicial');
      expect(i.porNombre).toBe('Carga inicial');
      expect(Number.isNaN(Date.parse(i.en))).toBe(false);
    }
    expect(respuesta.configVersion).toBe(1);
    expect(respuesta.ahora).toBe(AHORA.toISOString());
  });

  it('un Lector puede leer la configuración', async () => {
    const res = await pedir('carla.munoz@demo.local');
    expect(res.status).toBe(200);
    expect(ConfiguracionRespuestaSchema.safeParse(res.body).success).toBe(true);
    expect((res.body as ConfiguracionRespuesta).items).toHaveLength(159);
  });

  it('sin token o con token inválido responde 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/configuracion').expect(401);
    await request(app.getHttpServer()).get('/api/v1/configuracion').set('Authorization', 'Bearer basura').expect(401);
  });

  it('leerItems con ids devuelve solo esos ítems y excluye los eliminados', async () => {
    const repositorio = app.get(ConfiguracionRepository);
    const spanner = app.get(SpannerService);
    expect((await repositorio.leerItems(undefined, ['proceso', 'r_renta_min'])).map((i) => i.id)).toEqual([
      'r_renta_min',
      'proceso',
    ]);
    expect(await repositorio.leerItems(undefined, [])).toEqual([]);
    // Dentro de una transacción también funciona (lo usará el guardado de lotes).
    const enTx = await spanner.runInTransaction((tx) => repositorio.leerItems(tx, ['p_full']));
    expect(enTx.map((i) => i.id)).toEqual(['p_full']);

    await spanner.runInTransaction((tx) => tx.ejecutar(`UPDATE filtro SET eliminado = true WHERE id = 'r_renta_min'`));
    expect((await repositorio.leerItems(undefined, ['r_renta_min'])).length).toBe(0);
  });
});

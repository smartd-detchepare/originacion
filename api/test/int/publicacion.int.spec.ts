import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  construirPropuesta,
  hoyISO,
  normRut,
  type ConfiguracionRespuesta,
  type ExcepcionPublicable,
  type ItemConfig,
} from '@originacion/contracts';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { tablasBice } from '../../../db/seed/bice.ts';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { Reloj } from '../../src/common/reloj.js';
import { PublicacionRepository } from '../../src/publicacion/publicacion.repository.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';
import { aislarOutbox } from './outbox-aislado.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
  process.env['FEATURE_EXCEPCIONES'] = 'true';
});

const FUERA_DE_VENTANA = new Date('2026-11-10T15:30:00.000Z'); // 12:30 del 10-nov (Santiago, UTC-3)
const DENTRO_DE_VENTANA = new Date('2026-11-11T02:30:00.000Z'); // 23:30 del 10-nov
const HOY = '2026-11-10';
const PEDRO = 'pedro.soto@demo.local'; // Editor
const CARLA = 'carla.munoz@demo.local'; // Lector
const LUIS = 'luis.perez@demo.local'; // Admin

type Fila = Record<string, unknown>;

function rutDe(cuerpo: number): string {
  for (const dv of '0123456789K') {
    const r = normRut(`${cuerpo}-${dv}`);
    if (r !== null) return r;
  }
  throw new Error('imposible');
}

const TABLAS_PUBLICADAS = [
  'MANTENEDOR_REGLAS_FILTRO',
  'MANTENEDOR_REGLAS_CONDICION',
  'MANTENEDOR_NOVEDADES_FILTRO',
  'MANTENEDOR_EXCEPCION_RUT',
  'MANTENEDOR_PARAMETROS_PROCESO',
  'MANTENEDOR_CONTROL_PAUSA',
  'MANTENEDOR_FILTRO_SQL',
];

describe('Publicación al proceso en cada guardado (emulador, base temporal)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  let sinExcepciones: INestApplication; // misma base, con FEATURE_EXCEPCIONES=false
  let spanner: SpannerService;
  let ahora = FUERA_DE_VENTANA;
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
  const post = async (ruta: string, correo: string, cuerpo: unknown, destino: INestApplication = app) =>
    request(destino.getHttpServer())
      .post(`/api/v1/${ruta}`)
      .set('Authorization', `Bearer ${await token(correo)}`)
      .send(cuerpo as object);
  const items = async (): Promise<ItemConfig[]> =>
    (
      (
        await request(app.getHttpServer())
          .get('/api/v1/configuracion')
          .set('Authorization', `Bearer ${await token(CARLA)}`)
      ).body as ConfiguracionRespuesta
    ).items;
  /** Guarda un ítem con la versión actual como base. */
  const guardar = async (id: string, data: Record<string, unknown>, destino: INestApplication = app) => {
    const actual = (await items()).find((i) => i.id === id);
    if (actual === undefined) throw new Error(`No existe ${id}`);
    return post('configuracion/cambios', PEDRO, { cambios: [{ id, version: actual.version, data }] }, destino);
  };

  const publicada = (tabla: string, orden = '1'): Promise<Fila[]> =>
    spanner.consultar(
      `SELECT * ${tabla.endsWith('CONTROL_PAUSA') ? 'REPLACE (CAST(fecha_desde AS STRING) AS fecha_desde)' : ''}
       FROM mantenedor_propuesta.${tabla} ORDER BY ${orden}`,
    );
  const instantanea = async (): Promise<string> => {
    const r: Record<string, Fila[]> = {};
    for (const t of ['filtro', 'parametro_proceso', 'auditoria', 'lote_cambio', 'config_estado', 'excepcion_rut']) {
      r[t] = await spanner.consultar(`SELECT * FROM mantenedor_config.${t} ORDER BY 1`);
    }
    for (const t of TABLAS_PUBLICADAS) r[t] = await publicada(t, t.includes('CONDICION') ? '1, 2, 3' : '1');
    return JSON.stringify(r);
  };

  /** Lo que daría la traducción sobre la configuración actual. */
  const traduccion = async () => {
    const todos = await items();
    const metadata = await spanner.consultar<{
      NOMBRE_TABLA: string;
      NOMBRE_COLUMNA: string;
      TIPO_DATO_BQ: string | null;
    }>('SELECT NOMBRE_TABLA, NOMBRE_COLUMNA, TIPO_DATO_BQ FROM mantenedor_propuesta.METADATA_TABLONES_ORIGINACION');
    const excepciones = await spanner.consultar<ExcepcionPublicable>(
      `SELECT rut, tipo, motivo, CAST(vigente_hasta AS STRING) AS vigenteHasta, actualizado_por AS actualizadoPor,
              FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E*SZ', actualizado_en, 'UTC') AS actualizadoEn FROM mantenedor_config.excepcion_rut`,
    );
    return construirPropuesta({
      filtros: todos.filter((i) => i.seccion === 'restricciones' || i.seccion === 'novedades'),
      parametros: todos.filter((i) => i.seccion === 'parametros' || i.seccion === 'proceso'),
      excepciones,
      metadata,
      hoy: hoyISO(ahora),
    });
  };
  const ordenado = (filas: Fila[], columnas: string[]): string =>
    JSON.stringify(
      filas
        .map((f) => columnas.map((c) => (f[c] === undefined || f[c] === null ? null : String(f[c]))))
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    );

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    // La metadata de los tablones la carga ingeniería de datos; en la base temporal se siembra con la de BICE.
    const metadata = tablasBice()[0]?.filas ?? [];
    await base.database.table('mantenedor_propuesta.METADATA_TABLONES_ORIGINACION').insert(metadata);
    const compilar = async (configurar?: (c: ConfigService) => ConfigService) => {
      let creador = Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(SPANNER_CONFIG)
        .useValue(base.config)
        .overrideProvider(Reloj)
        .useValue({ ahora: () => ahora });
      if (configurar) {
        const original = (
          await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(SPANNER_CONFIG)
            .useValue(base.config)
            .compile()
        ).get(ConfigService);
        creador = creador.overrideProvider(ConfigService).useValue(configurar(original));
      }
      const a = (await creador.compile()).createNestApplication();
      configurarApp(a);
      await a.init();
      return a;
    };
    app = await compilar();
    sinExcepciones = await compilar(
      (original) =>
        ({
          get: (k: string, o?: unknown) => (k === 'FEATURE_EXCEPCIONES' ? false : original.get(k as never, o as never)),
          getOrThrow: (k: string, o?: unknown) =>
            k === 'FEATURE_EXCEPCIONES' ? false : original.getOrThrow(k as never, o as never),
        }) as unknown as ConfigService,
    );
    spanner = app.get(SpannerService);
  });

  afterEach(() => {
    ahora = FUERA_DE_VENTANA;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await sinExcepciones?.close();
    await app?.close();
    await base?.borrar();
  });

  const filasFiltro = (): Promise<Fila[]> =>
    spanner.consultar(
      `SELECT FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E*SZ', generado_en, 'UTC') AS generado_en, sql_where, avisos, generado_por, estado
       FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL ORDER BY generado_en`,
    );
  const getWhere = async () =>
    request(app.getHttpServer())
      .get('/api/v1/publicacion/where')
      .set('Authorization', `Bearer ${await token(LUIS)}`);

  it('tabla vacía (aún sin guardados): GET /publicacion/where arma el WHERE al vuelo', async () => {
    expect(await filasFiltro()).toHaveLength(0);
    const res = await getWhere();
    expect(res.status).toBe(200);
    const r = res.body as { fecha: string; generado_en: string | null; sql: string };
    expect(r.generado_en).toBeNull();
    expect(r.fecha).toBe(HOY);
    expect(r.sql).toContain('última configuración guardada');
    expect(r.sql).toContain('WHERE');
    expect(await filasFiltro()).toHaveLength(0); // el respaldo no escribe
  });

  it('guardar una restricción deja una versión nueva con sus condiciones, y V_REGLAS_VIGENTES la muestra', async () => {
    expect(await publicada('MANTENEDOR_REGLAS_FILTRO')).toHaveLength(0);

    expect((await guardar('r_mora_dir_cmf', { on: true, meses: 1, monto: 0 })).status).toBe(200);
    let versiones = (await publicada('MANTENEDOR_REGLAS_FILTRO', 'regla_id, version')).filter(
      (r) => r['regla_id'] === 'r_mora_dir_cmf',
    );
    expect(versiones.map((r) => Number(r['version']))).toEqual([1]);

    expect((await guardar('r_mora_dir_cmf', { on: true, meses: 1, monto: 50000 })).status).toBe(200);
    versiones = (await publicada('MANTENEDOR_REGLAS_FILTRO', 'regla_id, version')).filter(
      (r) => r['regla_id'] === 'r_mora_dir_cmf',
    );
    expect(versiones.map((r) => Number(r['version']))).toEqual([1, 2]);
    expect(versiones[1]).toMatchObject({ estado_activo: true, usuario_aplicador: PEDRO });

    const vigentes = await spanner.consultar<Fila>(
      `SELECT version, nombre_columna FROM mantenedor_propuesta.V_REGLAS_VIGENTES WHERE regla_id = 'r_mora_dir_cmf' ORDER BY nombre_columna`,
    );
    expect(vigentes.map((v) => [Number(v['version']), v['nombre_columna']])).toEqual([[2, 'CMF_MORA_TOTAL_1']]);
  });

  it('guardar sin cambio de negocio no crea versión; desactivar crea una con fecha y autor', async () => {
    const antes = await publicada('MANTENEDOR_REGLAS_FILTRO');
    expect((await guardar('r_mora_dir_cmf', { on: true, meses: 1, monto: 50000 })).status).toBe(200);
    expect(await publicada('MANTENEDOR_REGLAS_FILTRO')).toEqual(antes);

    expect((await guardar('r_mora_dir_cmf', { on: false, meses: 1, monto: 50000 })).status).toBe(200);
    const ultima = (await publicada('MANTENEDOR_REGLAS_FILTRO', 'regla_id, version'))
      .filter((r) => r['regla_id'] === 'r_mora_dir_cmf')
      .at(-1);
    expect(ultima).toMatchObject({ estado_activo: false, usuario_desactivador: PEDRO });
    expect(Number(ultima?.['version'])).toBe(3);
    expect(ultima?.['fecha_desactivacion']).toBeTruthy();
    const vigentes = await spanner.consultar<Fila>(
      `SELECT * FROM mantenedor_propuesta.V_REGLAS_VIGENTES WHERE regla_id = 'r_mora_dir_cmf'`,
    );
    expect(vigentes).toHaveLength(0);
    expect((await guardar('r_mora_dir_cmf', { on: true, meses: 1, monto: 50000 })).status).toBe(200);
  });

  it('ventana con columnas: desmarcar una publica una versión nueva sin su condición; sin columnas no cambia nada', async () => {
    const versiones = async () =>
      (await publicada('MANTENEDOR_REGLAS_FILTRO', 'regla_id, version'))
        .filter((r) => r['regla_id'] === 'r_cast_dir_cmf')
        .map((r) => Number(r['version']));
    const vigentes = async () =>
      (
        await spanner.consultar<Fila>(
          `SELECT nombre_columna FROM mantenedor_propuesta.V_REGLAS_VIGENTES WHERE regla_id = 'r_cast_dir_cmf' ORDER BY nombre_columna`,
        )
      ).map((v) => v['nombre_columna']);

    const sin = { on: true, meses: 60, monto: 0 };
    expect((await guardar('r_cast_dir_cmf', sin)).status).toBe(200);
    const antes = await versiones();
    const columnasAntes = await vigentes();
    expect(columnasAntes).toContain('CAST_CMF_49_60');

    // Mismo negocio y sin `columnas`: ninguna versión nueva.
    expect((await guardar('r_cast_dir_cmf', sin)).status).toBe(200);
    expect(await versiones()).toEqual(antes);

    // Con `columnas` sin una que hoy se publica: versión nueva sin esa condición.
    const columnas = columnasAntes.filter((c) => c !== 'CAST_CMF_49_60');
    expect((await guardar('r_cast_dir_cmf', { ...sin, columnas })).status).toBe(200);
    expect(await versiones()).toEqual([...antes, Math.max(...antes) + 1]);
    expect(await vigentes()).toEqual(columnas);
  });

  it('novedad y parámetros dejan sus tablas iguales a la traducción', async () => {
    expect((await guardar('n_BCO_DEU_CON_CUO', { on: true, monto: 600000, meses: 2 })).status).toBe(200);
    expect((await guardar('r_renta_min', { on: true, value: 2300000 })).status).toBe(200);
    expect((await guardar('p_ventana', { value: [3, 18] })).status).toBe(200);

    const t = await traduccion();
    const novedades = await spanner.consultar<Fila>(
      `SELECT * REPLACE (CAST(monto_minimo AS STRING) AS monto_minimo) FROM mantenedor_propuesta.MANTENEDOR_NOVEDADES_FILTRO`,
    );
    const cols = ['nombre_tabla', 'nombre_columna', 'tipo_novedad', 'meses_minimos', 'descripcion', 'estado_activo'];
    expect(ordenado(novedades, cols)).toBe(ordenado(t.novedades, cols));
    const cuo = novedades.find((n) => n['nombre_columna'] === 'BCO_DEU_CON_CUO');
    expect(Number(cuo?.['monto_minimo'])).toBe(600000);

    const parametros = await publicada('MANTENEDOR_PARAMETROS_PROCESO');
    const pc = ['parametro', 'valor', 'tipo_dato', 'descripcion'];
    expect(ordenado(parametros, pc)).toBe(ordenado(t.parametros, pc));
    expect(parametros.find((p) => p['parametro'] === 'MONTO_EXCLUSION_PROSPECTO')?.['valor']).toBe('2300000');
    expect(parametros.find((p) => p['parametro'] === 'HORA_BLOQUEO_INICIO_DESDE')?.['valor']).toBe('3');
  });

  it('excepciones: agregar, editar y quitar dejan MANTENEDOR_EXCEPCION_RUT igual a la traducción', async () => {
    const [a, b] = [rutDe(11_000_001), rutDe(11_000_002)];
    const res = await post('excepciones/cambios', PEDRO, {
      agregar: [
        { rut: a, tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: null },
        { rut: b, tipo: 'NUNCA', motivo: 'Fraude', vigenteHasta: '2026-12-31' },
      ],
    });
    expect(res.status).toBe(200);
    const cols = ['rut', 'dv', 'decision', 'motivo', 'vigente_hasta'];
    const igual = async () => {
      const t = await traduccion();
      const filas = await spanner.consultar<Fila>(
        `SELECT rut, dv, decision, motivo, CAST(vigente_hasta AS STRING) AS vigente_hasta FROM mantenedor_propuesta.MANTENEDOR_EXCEPCION_RUT`,
      );
      expect(ordenado(filas, cols)).toBe(ordenado(t.excepciones, cols));
      return filas;
    };
    expect(await igual()).toHaveLength(2);

    const guardadas = (res.body as { items: Array<{ rut: string; version: number }> }).items;
    const va = guardadas.find((i) => i.rut === a)!;
    const vb = guardadas.find((i) => i.rut === b)!;
    expect(
      (
        await post('excepciones/cambios', PEDRO, {
          editar: [{ rut: a, version: va.version, tipo: 'NUNCA', motivo: 'Cambio', vigenteHasta: null }],
          quitar: [{ rut: b, version: vb.version }],
        })
      ).status,
    ).toBe(200);
    const filas = await igual();
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ decision: 'NUNCA', motivo: 'Cambio' });
  });

  it('detener el proceso hasta una fecha y reanudarlo deja el control correcto, sin futuras sobrantes', async () => {
    const control = async () =>
      (await publicada('MANTENEDOR_CONTROL_PAUSA')).map((f) => [String(f['fecha_desde']), f['solicitar_pausa']]);
    expect((await guardar('proceso', { activo: false, hasta: '2026-11-17' })).status).toBe(200);
    expect(await control()).toEqual([
      [HOY, true],
      ['2026-11-18', false],
    ]);
    expect((await guardar('proceso', { activo: true, hasta: null })).status).toBe(200);
    expect(await control()).toEqual([[HOY, false]]);
  });

  it('dos guardados concurrentes (proceso y p_full) dejan el control correcto', async () => {
    const [x, y] = await Promise.all([
      guardar('proceso', { activo: false, hasta: '2026-11-17' }),
      guardar('p_full', { value: '2026-11-15' }),
    ]);
    expect([x.status, y.status]).toEqual([200, 200]);
    const filas = (await publicada('MANTENEDOR_CONTROL_PAUSA')).map((f) => [
      String(f['fecha_desde']),
      f['solicitar_pausa'],
      f['tipo_envio'],
    ]);
    expect(filas).toEqual([
      [HOY, true, 'MASIVO'],
      ['2026-11-16', true, 'NORMAL'],
      ['2026-11-18', false, 'NORMAL'],
    ]);
  });

  it('409, 423 y 400 no dejan ninguna fila nueva en el schema publicado', async () => {
    const antes = await instantanea();
    const actual = (await items()).find((i) => i.id === 'r_renta_min')!;

    const viejo = await post('configuracion/cambios', PEDRO, {
      cambios: [{ id: 'r_renta_min', version: actual.version - 1, data: { on: true, value: 1000000 } }],
    });
    expect(viejo.status).toBe(409);

    ahora = DENTRO_DE_VENTANA;
    const bloqueado = await post('configuracion/cambios', PEDRO, {
      cambios: [{ id: 'r_renta_min', version: actual.version, data: { on: true, value: 1000000 } }],
    });
    expect(bloqueado.status).toBe(423);
    ahora = FUERA_DE_VENTANA;

    const proceso = (await items()).find((i) => i.id === 'proceso')!;
    const invalido = await post('configuracion/cambios', PEDRO, {
      cambios: [{ id: 'proceso', version: proceso.version, data: { activo: true, hasta: '2026-12-01' } }],
    });
    expect(invalido.status).toBe(400);

    expect(await instantanea()).toBe(antes);
  });

  it('un error al publicar devuelve 500 y no guarda configuración ni auditoría', async () => {
    const antes = await instantanea();
    vi.spyOn(PublicacionRepository.prototype, 'aplicar').mockRejectedValue(new Error('fallo forzado'));
    const res = await guardar('r_renta_min', { on: true, value: 1900000 });
    expect(res.status).toBe(500);
    vi.restoreAllMocks();
    expect(await instantanea()).toBe(antes);
  });

  it('con FEATURE_EXCEPCIONES=false se borran las excepciones publicadas en cualquier guardado', async () => {
    expect((await publicada('MANTENEDOR_EXCEPCION_RUT')).length).toBeGreaterThan(0);
    expect((await guardar('r_renta_min', { on: true, value: 2100000 }, sinExcepciones)).status).toBe(200);
    expect(await publicada('MANTENEDOR_EXCEPCION_RUT')).toHaveLength(0);
    // La configuración de excepciones del mantenedor no se toca.
    expect((await spanner.consultar('SELECT rut FROM mantenedor_config.excepcion_rut')).length).toBeGreaterThan(0);
    // Con la opción encendida, el siguiente guardado de excepciones las vuelve a dejar iguales a la traducción.
    expect(
      (
        await post('excepciones/cambios', PEDRO, {
          agregar: [{ rut: rutDe(11_000_003), tipo: 'SIEMPRE', motivo: 'Otra', vigenteHasta: null }],
        })
      ).status,
    ).toBe(200);
    expect((await publicada('MANTENEDOR_EXCEPCION_RUT')).length).toBe(
      (await spanner.consultar('SELECT rut FROM mantenedor_config.excepcion_rut')).length,
    );
  });

  it('tras varios guardados, V_REGLAS_VIGENTES coincide con construirPropuesta sobre la configuración final', async () => {
    expect((await guardar('r_cast_int', { on: false, value: true })).status).toBe(200);
    const t = await traduccion();
    const esperado: Fila[] = [];
    for (const r of t.reglas.filter((x) => x['estado_activo'] === true)) {
      const cs = t.condiciones.filter((c) => c['regla_id'] === r['regla_id']);
      if (cs.length === 0) esperado.push({ regla_id: r['regla_id'], condicion_id: null });
      for (const c of cs) esperado.push({ ...c });
    }
    const cols = [
      'regla_id',
      'condicion_id',
      'nombre_tabla',
      'nombre_columna',
      'operador',
      'valor_corte',
      'valor_corte_hasta',
      'nulo_cumple',
    ];
    const vigentes = await spanner.consultar<Fila>('SELECT * FROM mantenedor_propuesta.V_REGLAS_VIGENTES');
    expect(vigentes.length).toBeGreaterThan(20);
    expect(ordenado(vigentes, cols)).toBe(ordenado(esperado, cols));
  });

  it('GET /publicacion/sin-traduccion queda vacío con la carga final y exige autenticación', async () => {
    expect((await request(app.getHttpServer()).get('/api/v1/publicacion/sin-traduccion')).status).toBe(401);
    const res = await request(app.getHttpServer())
      .get('/api/v1/publicacion/sin-traduccion')
      .set('Authorization', `Bearer ${await token(CARLA)}`);
    expect(res.status).toBe(200);
    const { ids } = res.body as { ids: string[] };
    // Con la lista final de la fase 15 todas las restricciones se traducen a condiciones.
    expect(ids).toEqual([]);
  });

  it('GET /publicacion/where: solo Admin; el SQL trae la regla activa y no la apagada', async () => {
    const get = async (correo?: string) => {
      const r = request(app.getHttpServer()).get('/api/v1/publicacion/where');
      return correo === undefined ? r : r.set('Authorization', `Bearer ${await token(correo)}`);
    };
    expect((await get()).status).toBe(401);
    expect((await get(CARLA)).status).toBe(403);
    expect((await get(PEDRO)).status).toBe(403);

    expect((await guardar('r_renta_min', { on: true, value: 2300000 })).status).toBe(200);
    expect((await guardar('r_mora_dir_cmf', { on: false, meses: 1, monto: 50000 })).status).toBe(200);
    const res = await get(LUIS);
    expect(res.status).toBe(200);
    const { fecha, sql, avisos } = res.body as { fecha: string; sql: string; avisos: string[] };
    expect(fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sql).toContain('WHERE');
    expect(sql).toContain('RENTA.RTA_FINAL_MONTO');
    expect(sql).not.toContain('CMF_MORA_TOTAL_1');
    expect(Array.isArray(avisos)).toBe(true);
    expect((await guardar('r_mora_dir_cmf', { on: true, meses: 1, monto: 50000 })).status).toBe(200);
  });

  it('guardar una restricción deja una fila nueva con el WHERE de lo recién escrito; sin cambio de texto no agrega otra', async () => {
    const n0 = (await filasFiltro()).length;
    expect((await guardar('r_renta_min', { on: true, value: 2400000 })).status).toBe(200);
    let filas = await filasFiltro();
    expect(filas).toHaveLength(n0 + 1);
    expect(filas.at(-1)).toMatchObject({ generado_por: PEDRO });
    expect(String(filas.at(-1)?.['sql_where'])).toContain('RENTA.RTA_FINAL_MONTO < 2400000');
    expect(Array.isArray(filas.at(-1)?.['avisos'])).toBe(true);

    // El texto sale de lo que acaba de escribir el DML de esta misma transacción, no de lo anterior.
    expect((await guardar('r_renta_min', { on: true, value: 2500000 })).status).toBe(200);
    filas = await filasFiltro();
    expect(filas).toHaveLength(n0 + 2);
    const ultimo = String(filas.at(-1)?.['sql_where']);
    expect(ultimo).toContain('RENTA.RTA_FINAL_MONTO < 2500000');
    expect(ultimo).not.toContain('2400000');
    expect(String(filas.at(-2)?.['sql_where'])).toContain('2400000'); // el historial conserva el texto anterior

    // Guardar lo mismo (sin cambio de negocio) o algo que no entra al WHERE (un parámetro) no agrega fila.
    expect((await guardar('r_renta_min', { on: true, value: 2500000 })).status).toBe(200);
    expect((await guardar('p_ventana', { value: [4, 19] })).status).toBe(200);
    expect(await filasFiltro()).toHaveLength(n0 + 2);

    // Un cambio de texto en otro día (la primera línea) no cuenta por sí solo.
    ahora = new Date('2026-11-12T15:30:00.000Z');
    expect((await guardar('p_ventana', { value: [3, 18] })).status).toBe(200);
    expect(await filasFiltro()).toHaveLength(n0 + 2);
  });

  it('estado: solo la última fila es true; sin cambios no inserta, y con todas en false la última vuelve a true', async () => {
    const soloLaUltima = (filas: Fila[]) => filas.map((f) => f['estado']);
    let filas = await filasFiltro();
    expect(filas.length).toBeGreaterThanOrEqual(2);
    expect(soloLaUltima(filas)).toEqual([...Array<boolean>(filas.length - 1).fill(false), true]);

    // Guardar sin cambios: no inserta y la vigente sigue true.
    expect((await guardar('r_renta_min', { on: true, value: 2500000 })).status).toBe(200);
    expect(soloLaUltima(await filasFiltro())).toEqual(soloLaUltima(filas));

    // Simula una base recién migrada a V009 (todas en false) y guarda sin cambios: la última queda true, sin fila nueva.
    await spanner.runInTransaction((tx) =>
      tx.ejecutar('UPDATE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL SET estado = FALSE WHERE TRUE'),
    );
    expect((await filasFiltro()).every((f) => f['estado'] === false)).toBe(true);
    expect((await guardar('r_renta_min', { on: true, value: 2500000 })).status).toBe(200);
    filas = await filasFiltro();
    expect(soloLaUltima(filas)).toEqual([...Array<boolean>(filas.length - 1).fill(false), true]);
  });

  it('GET /publicacion/where devuelve exactamente lo guardado, con la hora de generación', async () => {
    const filas = await filasFiltro();
    const ultima = filas.at(-1)!;
    const res = await getWhere();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      fecha: hoyISO(new Date(String(ultima['generado_en']))),
      generado_en: ultima['generado_en'],
      sql: ultima['sql_where'],
      avisos: ultima['avisos'],
    });
  });

  it('una excepción con fecha queda en el texto guardado con su vencimiento; quitarla agrega otra fila', async () => {
    const antes = (await filasFiltro()).length;
    const rut = rutDe(11_000_010);
    const res = await post('excepciones/cambios', PEDRO, {
      agregar: [{ rut, tipo: 'NUNCA', motivo: 'Prueba T15.8', vigenteHasta: '2026-12-20' }],
    });
    expect(res.status).toBe(200);
    let filas = await filasFiltro();
    expect(filas).toHaveLength(antes + 1);
    const cuerpo = Number(rut.split('-')[0]?.replace(/\./g, ''));
    const sql = String(filas.at(-1)?.['sql_where']);
    expect(sql).toContain("CURRENT_DATE('America/Santiago') <= DATE '2026-12-20'");
    expect(sql).toContain(String(cuerpo));

    const item = (res.body as { items: Array<{ rut: string; version: number }> }).items.find((i) => i.rut === rut)!;
    expect((await post('excepciones/cambios', PEDRO, { quitar: [{ rut, version: item.version }] })).status).toBe(200);
    filas = await filasFiltro();
    expect(filas).toHaveLength(antes + 2);
    expect(String(filas.at(-1)?.['sql_where'])).not.toContain("DATE '2026-12-20'");
  });
});

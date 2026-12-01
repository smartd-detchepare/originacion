import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  ConfiguracionRespuesta,
  ConflictoRespuesta,
  GuardarCambiosRespuesta,
  ItemConfig,
  ValidacionRespuesta,
} from '@originacion/contracts';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { AuditoriaService } from '../../src/auditoria/auditoria.service.js';
import { Reloj } from '../../src/common/reloj.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';
import { aislarOutbox } from './outbox-aislado.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

// Bloqueo por defecto 23:00 a 04:00 (America/Santiago, verano = UTC-3).
const FUERA_DE_VENTANA = new Date('2026-11-10T15:30:00.000Z'); // 12:30
const DENTRO_DE_VENTANA = new Date('2026-11-11T02:30:00.000Z'); // 23:30 del 10-nov

const PEDRO = 'pedro.soto@demo.local'; // Editor
const ANA = 'ana.rojas@demo.local'; // Editor
const LUIS = 'luis.perez@demo.local'; // Admin
const CARLA = 'carla.munoz@demo.local'; // Lector

type Fila = Record<string, unknown>;
interface Cambio {
  id: string;
  version: number;
  data: Record<string, unknown>;
  sobrescribe?: string;
}

describe('POST /configuracion/cambios contra Spanner (emulador, base temporal con seed)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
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
  const guardar = async (correo: string, cuerpo: unknown) =>
    request(app.getHttpServer())
      .post('/api/v1/configuracion/cambios')
      .set('Authorization', `Bearer ${await token(correo)}`)
      .send(cuerpo as object);
  const leer = async (): Promise<ConfiguracionRespuesta> => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/configuracion')
      .set('Authorization', `Bearer ${await token(CARLA)}`);
    return res.body as ConfiguracionRespuesta;
  };
  const item = async (id: string): Promise<ItemConfig> => {
    const encontrado = (await leer()).items.find((i) => i.id === id);
    if (encontrado === undefined) throw new Error(`No existe el ítem ${id}`);
    return encontrado;
  };
  /** Cambio con la versión actual del servidor como base. */
  const cambio = async (id: string, data: Record<string, unknown>, extra: Partial<Cambio> = {}): Promise<Cambio> => ({
    id,
    version: (await item(id)).version,
    data,
    ...extra,
  });

  /** Contenido completo de las tablas que escribe un guardado. */
  const instantanea = async (): Promise<string> => {
    const tablas = ['filtro', 'parametro_proceso', 'auditoria', 'lote_cambio', 'config_estado'];
    const resultado: Record<string, Fila[]> = {};
    for (const t of tablas) resultado[t] = await spanner.consultar(`SELECT * FROM ${t} ORDER BY 1`);
    return JSON.stringify(resultado);
  };
  const auditoriaDe = (loteId: string) =>
    spanner.consultar<Fila>('SELECT * FROM auditoria WHERE lote_id = @loteId ORDER BY entidad_id', { loteId });
  const contar = async (tabla: string): Promise<number> =>
    Number((await spanner.consultar<{ n: number }>(`SELECT COUNT(*) AS n FROM ${tabla}`))[0]?.n);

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

  afterEach(() => {
    ahora = FUERA_DE_VENTANA;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
    await base?.borrar();
  });

  it('guardado OK: versiones +1, una fila de auditoría por ítem, un lote, configVersion +1 y valores persistidos', async () => {
    const antes = await leer();
    const lotesAntes = await contar('lote_cambio');
    const auditoriasAntes = await contar('auditoria');
    const slider = await item('r_renta_min');
    const cambios = [
      await cambio('r_renta_min', { on: true, value: 2300000 }),
      await cambio('p_full', { value: '2026-08-01' }),
    ];

    const res = await guardar(PEDRO, { comentario: '  Ajuste mensual ', cambios });

    expect(res.status).toBe(200);
    const cuerpo = res.body as GuardarCambiosRespuesta;
    expect(cuerpo.configVersion).toBe(antes.configVersion + 1);
    expect(cuerpo.items.map((i) => [i.id, i.version, i.por, i.porNombre]).sort()).toEqual([
      ['p_full', 2, PEDRO, 'Pedro Soto'],
      ['r_renta_min', 2, PEDRO, 'Pedro Soto'],
    ]);

    // Persistido y visible en GET.
    expect((await item('r_renta_min')).data).toEqual({ on: true, value: 2300000 });
    expect((await item('p_full')).data).toEqual({ value: '2026-08-01' });
    expect((await leer()).configVersion).toBe(antes.configVersion + 1);
    // Los demás ítems no cambiaron.
    const otros = (await leer()).items.filter((i) => !['r_renta_min', 'p_full'].includes(i.id));
    expect(otros).toEqual(antes.items.filter((i) => !['r_renta_min', 'p_full'].includes(i.id)));

    // Un lote, dos filas de auditoría.
    expect(await contar('lote_cambio')).toBe(lotesAntes + 1);
    expect(await contar('auditoria')).toBe(auditoriasAntes + 2);
    const [lote] = await spanner.consultar<Fila>('SELECT * FROM lote_cambio WHERE id = @id', { id: cuerpo.loteId });
    expect(lote).toMatchObject({
      id: cuerpo.loteId,
      usuario: PEDRO,
      usuario_nombre: 'Pedro Soto',
      rol: 'Editor',
      comentario: 'Ajuste mensual',
      notificado_en: null,
    });
    expect(Number(lote?.['config_version'])).toBe(antes.configVersion + 1);
    expect(Number(lote?.['cantidad'])).toBe(2);
    const filas = await auditoriaDe(cuerpo.loteId);
    expect(filas).toHaveLength(2);
    const fila = (id: string) => filas.find((f) => f['entidad_id'] === id);
    expect(fila('r_renta_min')).toMatchObject({
      entidad: 'filtro',
      seccion: 'restricciones',
      accion: 'editar',
      antes: slider.data,
      despues: { on: true, value: 2300000 },
      usuario: PEDRO,
      rol: 'Editor',
      comentario: 'Ajuste mensual',
      sobrescribio: null,
    });
    expect(Number(fila('r_renta_min')?.['version'])).toBe(2);
    expect(fila('p_full')).toMatchObject({
      entidad: 'parametro_proceso',
      seccion: 'parametros',
      accion: 'editar',
      despues: { value: '2026-08-01' },
    });
  });

  it('un Admin también puede guardar', async () => {
    const res = await guardar(LUIS, { cambios: [await cambio('p_ventana', { value: [3, 16] })] });
    expect(res.status).toBe(200);
    expect((await item('p_ventana')).data).toEqual({ value: [3, 16] });
  });

  it('409: otra versión del servidor, no se escribe nada (ni los ítems que sí coincidían) y devuelve el servidor', async () => {
    const viejo = await cambio('r_renta_min', { on: true, value: 2400000 });
    expect((await guardar(ANA, { cambios: [{ ...viejo, data: { on: true, value: 2500000 } }] })).status).toBe(200);
    const alDia = await cambio('p_full', { value: '2026-09-01' });
    const servidor = await item('r_renta_min');
    const antes = await instantanea();

    const res = await guardar(PEDRO, { cambios: [alDia, viejo] });

    expect(res.status).toBe(409);
    const cuerpo = res.body as ConflictoRespuesta;
    expect(cuerpo.code).toBe('CONFLICTO');
    expect(cuerpo.conflictos).toEqual([
      {
        id: 'r_renta_min',
        servidor: {
          data: { on: true, value: 2500000 },
          version: servidor.version,
          por: ANA,
          porNombre: 'Ana Rojas',
          en: servidor.en,
        },
      },
    ]);
    expect(await instantanea()).toBe(antes);
  });

  it('409 solo informa los ítems en conflicto (varios) y la base queda idéntica', async () => {
    const a = await cambio('r_renta_min', { on: true, value: 2600000 });
    const b = await cambio('p_full', { value: '2026-10-01' });
    expect((await guardar(ANA, { cambios: [a, b] })).status).toBe(200);
    const antes = await instantanea();
    const res = await guardar(PEDRO, { cambios: [a, b, await cambio('p_ventana', { value: [1, 2] })] });
    expect(res.status).toBe(409);
    expect((res.body as ConflictoRespuesta).conflictos.map((c) => c.id).sort()).toEqual(['p_full', 'r_renta_min']);
    expect(await instantanea()).toBe(antes);
  });

  it('423 dentro del horario de bloqueo (con el detalle de la ventana) y 200 fuera de él', async () => {
    const c = await cambio('r_renta_min', { on: true, value: 2000000 });
    const antes = await instantanea();

    ahora = DENTRO_DE_VENTANA;
    const bloqueado = await guardar(PEDRO, { cambios: [c] });
    expect(bloqueado.status).toBe(423);
    expect(bloqueado.body).toMatchObject({
      code: 'EDICION_BLOQUEADA',
      desde: 23,
      hasta: 4,
      hastaIso: '2026-11-11T04:00:00-03:00',
    });
    expect(await instantanea()).toBe(antes);

    ahora = FUERA_DE_VENTANA;
    expect((await guardar(PEDRO, { cambios: [c] })).status).toBe(200);
  });

  it('el 423 se evalúa antes que el 409 y que la validación', async () => {
    ahora = DENTRO_DE_VENTANA;
    const res = await guardar(PEDRO, { cambios: [{ id: 'r_renta_min', version: 1, data: { on: true, value: -1 } }] });
    expect(res.status).toBe(423);
  });

  it('el cambio del propio p_bloqueo también se bloquea dentro del horario y rige desde el siguiente guardado', async () => {
    ahora = DENTRO_DE_VENTANA;
    const bloqueo = await cambio('p_bloqueo', { value: [1, 2] });
    const antes = await instantanea();
    expect((await guardar(LUIS, { cambios: [bloqueo] })).status).toBe(423);
    expect(await instantanea()).toBe(antes);

    // Fuera del horario se puede cambiar; la ventana nueva (12:00 a 13:00) ya incluye "ahora" (12:30).
    ahora = FUERA_DE_VENTANA;
    expect((await guardar(LUIS, { cambios: [await cambio('p_bloqueo', { value: [12, 13] })] })).status).toBe(200);
    const siguiente = await guardar(LUIS, { cambios: [await cambio('r_renta_min', { on: true, value: 2000000 })] });
    expect(siguiente.status).toBe(423);
    expect(siguiente.body).toMatchObject({ desde: 12, hasta: 13, hastaIso: '2026-11-10T13:00:00-03:00' });

    // Se restaura la ventana original desde una hora fuera de la ventana nueva.
    ahora = new Date('2026-11-10T20:00:00.000Z'); // 17:00
    expect((await guardar(LUIS, { cambios: [await cambio('p_bloqueo', { value: [23, 4] })] })).status).toBe(200);
    expect((await item('p_bloqueo')).data).toEqual({ value: [23, 4] });
  });

  it('un Lector recibe 403 SIN_PERMISO y no se escribe nada', async () => {
    const c = await cambio('r_renta_min', { on: true, value: 2000000 });
    const antes = await instantanea();
    const res = await guardar(CARLA, { cambios: [c] });
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: 'SIN_PERMISO' });
    expect(await instantanea()).toBe(antes);
  });

  it('sin token responde 401', async () => {
    await request(app.getHttpServer()).post('/api/v1/configuracion/cambios').send({}).expect(401);
  });

  describe('400 VALIDACION: no se escribe nada', () => {
    const rechazar = async (cambios: unknown[]) => {
      const antes = await instantanea();
      const res = await guardar(PEDRO, { cambios });
      expect(res.status).toBe(400);
      const cuerpo = res.body as ValidacionRespuesta;
      expect(cuerpo.code).toBe('VALIDACION');
      expect(await instantanea()).toBe(antes);
      return cuerpo.errores;
    };

    it('valor fuera de rango, aunque otro ítem del lote sea válido', async () => {
      const errores = await rechazar([
        await cambio('p_full', { value: '2026-12-01' }),
        await cambio('r_renta_min', { on: true, value: 99999999 }),
      ]);
      expect(errores).toEqual([{ ruta: 'cambios.1.data.value', mensaje: expect.stringContaining('entre') as string }]);
    });

    it('valor fuera de paso, mes fuera de buckets, desde > hasta y proceso con fecha pasada', async () => {
      const ventana = (await leer()).items.find((i) => i.tipo === 'window' && i.definicion['buckets'] !== undefined);
      const rango = (await leer()).items.find((i) => i.tipo === 'range' && i.seccion === 'restricciones');
      if (ventana === undefined || rango === undefined) throw new Error('El seed debería traer ventanas y un rango');
      const errores = await rechazar([
        await cambio('r_renta_min', { on: true, value: 2210000 }),
        await cambio(ventana.id, { ...ventana.data, meses: 5 }),
        await cambio(rango.id, { on: true, value: [rango.definicion['max'], rango.definicion['min']] }), // desde > hasta
        await cambio('proceso', { activo: false, hasta: '2026-11-09' }),
      ]);
      expect(errores.map((e) => e.ruta)).toEqual([
        'cambios.0.data.value',
        'cambios.1.data.meses',
        'cambios.2.data.value',
        'cambios.3.data.hasta',
      ]);
    });

    it('forma que no corresponde al tipo del ítem', async () => {
      const errores = await rechazar([await cambio('r_renta_min', { on: true, meses: 3 })]);
      expect(errores.map((e) => e.ruta)).toEqual(['cambios.0.data']);
    });

    it('ítem inexistente y ítem repetido en el lote', async () => {
      const c = await cambio('p_full', { value: '2026-12-01' });
      const errores = await rechazar([c, c, { id: 'no_existe', version: 1, data: { on: true } }]);
      expect(errores.map((e) => e.ruta)).toEqual(['cambios.1.id', 'cambios.2.id']);
    });

    it('cuerpo inválido según el esquema (lote vacío, `data` desconocido)', async () => {
      const antes = await instantanea();
      expect((await guardar(PEDRO, { cambios: [] })).status).toBe(400);
      expect((await guardar(PEDRO, { cambios: [{ id: 'p_full', version: 1, data: { x: 1 } }] })).status).toBe(400);
      expect(await instantanea()).toBe(antes);
    });
  });

  it('deduce la acción: desactivar, editar, detener y luego activar y reactivar', async () => {
    const accionesDe = async (loteId: string) =>
      Object.fromEntries((await auditoriaDe(loteId)).map((f) => [f['entidad_id'], f['accion']]));
    const literal = (await leer()).items.find((i) => i.tipo === 'literal');
    if (literal === undefined) throw new Error('El seed debería traer literales');

    const uno = await guardar(PEDRO, {
      cambios: [
        await cambio('r_renta_min', { on: false, value: 2000000 }), // solo `on`
        await cambio(literal.id, { on: false }), // solo `on`
        await cambio('p_full', { value: '2026-12-15' }), // parámetro: editar
        await cambio('proceso', { activo: false, hasta: '2026-11-17' }), // detener
        await cambio('p_ventana', { value: [4, 18] }),
      ],
    });
    expect(uno.status).toBe(200);
    expect(await accionesDe((uno.body as GuardarCambiosRespuesta).loteId)).toEqual({
      r_renta_min: 'desactivar',
      [literal.id]: 'desactivar',
      p_full: 'editar',
      proceso: 'detener',
      p_ventana: 'editar',
    });
    expect((await item('proceso')).data).toEqual({ activo: false, hasta: '2026-11-17' });

    const dos = await guardar(PEDRO, {
      cambios: [
        await cambio('r_renta_min', { on: true, value: 2000000 }), // solo `on`
        await cambio(literal.id, { on: true }),
        await cambio('proceso', { activo: true, hasta: null }), // reactivar
      ],
    });
    expect(dos.status).toBe(200);
    expect(await accionesDe((dos.body as GuardarCambiosRespuesta).loteId)).toEqual({
      r_renta_min: 'activar',
      [literal.id]: 'activar',
      proceso: 'reactivar',
    });

    // Cambiar `on` y el valor a la vez es `editar`.
    const tres = await guardar(PEDRO, { cambios: [await cambio('r_renta_min', { on: false, value: 2100000 })] });
    expect(await accionesDe((tres.body as GuardarCambiosRespuesta).loteId)).toEqual({ r_renta_min: 'editar' });
    // Detención con fecha de reactivación.
    const cuatro = await guardar(PEDRO, { cambios: [await cambio('proceso', { activo: false, hasta: '2026-11-17' })] });
    expect(cuatro.status).toBe(200);
    expect((await item('proceso')).data).toEqual({ activo: false, hasta: '2026-11-17' });
  });

  it('guarda `sobrescribio` solo en el ítem que lo trae', async () => {
    const res = await guardar(ANA, {
      cambios: [
        await cambio('r_renta_min', { on: true, value: 2150000 }, { sobrescribe: 'Pedro Soto v7' }),
        await cambio('p_full', { value: '2026-12-20' }),
      ],
    });
    expect(res.status).toBe(200);
    const filas = await auditoriaDe((res.body as GuardarCambiosRespuesta).loteId);
    expect(filas.map((f) => [f['entidad_id'], f['sobrescribio']])).toEqual([
      ['p_full', null],
      ['r_renta_min', 'Pedro Soto v7'],
    ]);
  });

  it('dos guardados con la misma versión base: uno gana (200) y el otro recibe 409; la base queda con un solo lote nuevo', async () => {
    const baseVersion = (await item('r_renta_min')).version;
    const configAntes = (await leer()).configVersion;
    const lotesAntes = await contar('lote_cambio');
    const peticion = (correo: string, value: number) =>
      guardar(correo, { cambios: [{ id: 'r_renta_min', version: baseVersion, data: { on: true, value } }] });

    const [a, b] = await Promise.all([peticion(PEDRO, 1000000), peticion(ANA, 1100000)]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const ganador = a.status === 200 ? { correo: PEDRO, value: 1000000 } : { correo: ANA, value: 1100000 };
    const final = await item('r_renta_min');
    expect(final).toMatchObject({
      version: baseVersion + 1,
      por: ganador.correo,
      data: { on: true, value: ganador.value },
    });
    expect((await leer()).configVersion).toBe(configAntes + 1);
    expect(await contar('lote_cambio')).toBe(lotesAntes + 1);
    const perdedor = a.status === 200 ? b : a;
    expect((perdedor.body as ConflictoRespuesta).conflictos[0]?.servidor.version).toBe(baseVersion + 1);
  });

  it('proceso: dos usuarios con la misma versión (detener y luego reactivar); el segundo recibe 409 y la auditoría suma una sola fila', async () => {
    const baseVersion = (await item('proceso')).version;
    const filasAntes = await contar('auditoria');
    const lotesAntes = await contar('lote_cambio');
    const sobreProceso = (correo: string, data: Record<string, unknown>) =>
      guardar(correo, {
        comentario: 'prueba de dos sesiones',
        cambios: [{ id: 'proceso', version: baseVersion, data }],
      });

    const primero = await sobreProceso(PEDRO, { activo: false, hasta: '2026-11-17' });
    expect(primero.status).toBe(200);
    const segundo = await sobreProceso(ANA, { activo: false, hasta: '2026-11-16' });

    expect(segundo.status).toBe(409);
    const cuerpo = segundo.body as ConflictoRespuesta;
    expect(cuerpo.code).toBe('CONFLICTO');
    expect(cuerpo.conflictos).toHaveLength(1);
    expect(cuerpo.conflictos[0]).toMatchObject({
      id: 'proceso',
      servidor: { version: baseVersion + 1, porNombre: 'Pedro Soto', data: { activo: false, hasta: '2026-11-17' } },
    });
    expect((await item('proceso')).data).toEqual({ activo: false, hasta: '2026-11-17' });
    expect(await contar('auditoria')).toBe(filasAntes + 1);
    expect(await contar('lote_cambio')).toBe(lotesAntes + 1);
    const filas = await auditoriaDe((primero.body as GuardarCambiosRespuesta).loteId);
    expect(filas.map((f) => [f['entidad_id'], f['accion'], f['usuario']])).toEqual([['proceso', 'detener', PEDRO]]);

    // El segundo reintenta con la versión nueva y reactiva.
    const reactivar = await guardar(ANA, {
      cambios: [{ id: 'proceso', version: baseVersion + 1, data: { activo: true, hasta: null } }],
    });
    expect(reactivar.status).toBe(200);
    const accion = await auditoriaDe((reactivar.body as GuardarCambiosRespuesta).loteId);
    expect(accion.map((f) => f['accion'])).toEqual(['reactivar']);
  });

  it('si falla la auditoría a mitad del guardado, se revierte todo (ítems, lote y config_estado)', async () => {
    const c = await cambio('r_renta_min', { on: true, value: 1500000 });
    const antes = await instantanea();
    vi.spyOn(app.get(AuditoriaService), 'registrar').mockRejectedValueOnce(new Error('falla simulada'));

    const res = await guardar(PEDRO, { cambios: [c, await cambio('p_full', { value: '2027-01-10' })] });

    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ code: 'ERROR_INTERNO' });
    expect(JSON.stringify(res.body)).not.toContain('falla simulada');
    expect(await instantanea()).toBe(antes);
  });
  describe('límites de las barras (solo Admin)', () => {
    it('un Admin guarda el máximo nuevo con un valor sobre el máximo anterior: 200, versión y auditoría', async () => {
      const auditoriasAntes = await contar('auditoria');
      const res = await guardar(LUIS, {
        cambios: [await cambio('r_renta_min', { on: true, value: 8000000, max: 10000000 })],
      });

      expect(res.status).toBe(200);
      const guardado = await item('r_renta_min');
      expect(guardado.data).toEqual({ on: true, value: 8000000, max: 10000000 });
      expect(guardado.por).toBe(LUIS);
      expect(await contar('auditoria')).toBe(auditoriasAntes + 1);
      const filas = await auditoriaDe((res.body as GuardarCambiosRespuesta).loteId);
      expect(filas[0]).toMatchObject({
        entidad_id: 'r_renta_min',
        despues: { on: true, value: 8000000, max: 10000000 },
      });
    });

    it('un Editor puede cambiar el valor si los límites quedan iguales, aunque los haya puesto un Admin', async () => {
      const actual = await item('r_renta_min');
      expect((actual.data as { max?: number }).max).toBe(10000000);
      const res = await guardar(PEDRO, {
        cambios: [await cambio('r_renta_min', { on: true, value: 9000000, max: 10000000 })],
      });
      expect(res.status).toBe(200);
      expect((await item('r_renta_min')).data).toEqual({ on: true, value: 9000000, max: 10000000 });
    });

    it('un Editor que cambia o quita los límites recibe 403 SIN_PERMISO y no queda ninguna fila nueva', async () => {
      for (const data of [
        { on: true, value: 9000000, max: 12000000 },
        { on: true, value: 2000000 },
        { on: true, value: 9000000, min: 100000, max: 10000000 },
      ]) {
        const c = await cambio('r_renta_min', data);
        const antes = await instantanea();
        const res = await guardar(PEDRO, { cambios: [c] });
        expect(res.status).toBe(403);
        expect(res.body).toMatchObject({ code: 'SIN_PERMISO' });
        expect(await instantanea()).toBe(antes);
      }
    });

    it('400 si el valor queda fuera de los límites o los límites no valen', async () => {
      const fuera = await guardar(LUIS, {
        cambios: [await cambio('r_renta_min', { on: true, value: 9000000, max: 5000000 })],
      });
      expect(fuera.status).toBe(400);
      const invertidos = await guardar(LUIS, {
        cambios: [await cambio('r_renta_min', { on: true, value: 500000, min: 600000, max: 600000 })],
      });
      expect(invertidos.status).toBe(400);
    });
  });
});

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  ActividadRespuesta,
  DescripcionesColumnasRespuesta,
  ValidacionRespuesta,
  VariablesRespuesta,
} from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { tablasBice } from '../../../db/seed/bice.ts';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';
import { aislarOutbox } from './outbox-aislado.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

const LUIS = 'luis.perez@demo.local'; // Admin
const PEDRO = 'pedro.soto@demo.local'; // Editor
const CARLA = 'carla.munoz@demo.local'; // Lector

const POR_TABLON = { ESTRATEGIA: 145, CMF: 108, COMERCIAL: 59, BANCO: 44, RENTA: 25, CLIENTE: 7 };

describe('Catálogo de variables (solo lectura) contra Spanner (emulador, base temporal)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;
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
  const pedir = async (correo: string, metodo: 'get' | 'post' | 'patch' | 'delete', ruta: string, cuerpo?: object) => {
    const servidor = request(app.getHttpServer());
    const r = servidor[metodo](`/api/v1/variables${ruta}`).set('Authorization', `Bearer ${await token(correo)}`);
    return cuerpo === undefined ? r : r.send(cuerpo);
  };

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    // La metadata de los tablones la carga ingeniería de datos; en la base temporal se siembra con la de BICE.
    const metadata = tablasBice()[0]?.filas ?? [];
    await base.database.table('mantenedor_propuesta.METADATA_TABLONES_ORIGINACION').insert(metadata);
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

  describe('permisos', () => {
    it('Editor y Lector reciben 403 y sin sesión 401', async () => {
      for (const correo of [PEDRO, CARLA]) {
        const res = await pedir(correo, 'get', '');
        expect(res.status).toBe(403);
        expect((res.body as { code: string }).code).toBe('SIN_PERMISO');
      }
      await request(app.getHttpServer()).get('/api/v1/variables').expect(401);
    });

    it('POST, PATCH y DELETE ya no existen (404), también para Admin', async () => {
      const id = randomUUID();
      const respuestas = [
        await pedir(LUIS, 'post', '', { codigo: 'X', nombre: 'x', diccionario: 'CMF', tipo: 'literal' }),
        await pedir(LUIS, 'patch', `/${id}`, { version: 1, nombre: 'x' }),
        await pedir(LUIS, 'delete', `/${id}?version=1`),
      ];
      for (const res of respuestas) expect(res.status).toBe(404);
    });
  });

  describe('listado', () => {
    it('Admin recibe las 388 columnas, ordenadas por tablón y posición, y `tablas` suma 388', async () => {
      const res = await pedir(LUIS, 'get', '');
      expect(res.status).toBe(200);
      const cuerpo = res.body as VariablesRespuesta;
      expect(cuerpo.items).toHaveLength(388);
      expect(cuerpo.total).toBe(388);
      expect(cuerpo.tablas.reduce((n, t) => n + t.total, 0)).toBe(388);
      expect(Object.fromEntries(cuerpo.tablas.map((t) => [t.tabla, t.total]))).toEqual(POR_TABLON);
      const claves = cuerpo.items.map((c) => `${c.tabla}|${String(c.posicion).padStart(6, '0')}|${c.columna}`);
      expect(claves).toEqual([...claves].sort());
      expect(cuerpo.items[0]).toMatchObject({
        tabla: 'BANCO',
        columna: expect.any(String),
        tipoDato: expect.any(String),
        fechaCarga: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
    });

    it('tabla=CMF devuelve las 108 de ese tablón y `tablas` sigue trayendo todos', async () => {
      const cuerpo = (await pedir(LUIS, 'get', '?tabla=CMF')).body as VariablesRespuesta;
      expect(cuerpo.items).toHaveLength(108);
      expect(cuerpo.total).toBe(108);
      expect(cuerpo.items.every((c) => c.tabla === 'CMF')).toBe(true);
      expect(cuerpo.tablas.reduce((n, t) => n + t.total, 0)).toBe(388);
    });

    it('q filtra por columna o descripción sin distinguir mayúsculas, y se combina con tabla', async () => {
      const todas = (await pedir(LUIS, 'get', '')).body as VariablesRespuesta;
      const ejemplo = todas.items.find((c) => c.tabla === 'BANCO')!;
      const porColumna = (await pedir(LUIS, 'get', `?q=${ejemplo.columna.toLowerCase()}`)).body as VariablesRespuesta;
      expect(porColumna.items.some((c) => c.columna === ejemplo.columna)).toBe(true);
      expect(
        porColumna.items.every(
          (c) =>
            c.columna.toLowerCase().includes(ejemplo.columna.toLowerCase()) ||
            (c.descripcion ?? '').toLowerCase().includes(ejemplo.columna.toLowerCase()),
        ),
      ).toBe(true);

      const porDescripcion = (await pedir(LUIS, 'get', '?q=DEUDA%20COMERCIAL%20BULLET')).body as VariablesRespuesta;
      expect(porDescripcion.total).toBeGreaterThan(0);
      expect(
        porDescripcion.items.every(
          (c) =>
            (c.descripcion ?? '').toLowerCase().includes('deuda comercial bullet') ||
            c.columna.toLowerCase().includes('deuda comercial bullet'),
        ),
      ).toBe(true);
      expect(porDescripcion.tablas.reduce((n, t) => n + t.total, 0)).toBe(388);

      const combinado = (await pedir(LUIS, 'get', `?tabla=CMF&q=${ejemplo.columna}`)).body as VariablesRespuesta;
      expect(combinado.items).toEqual(porColumna.items.filter((c) => c.tabla === 'CMF'));
      const ninguna = (await pedir(LUIS, 'get', '?q=zzz_no_existe')).body as VariablesRespuesta;
      expect(ninguna.items).toEqual([]);
      expect(ninguna.total).toBe(0);
    });

    it('marca el uso en restricciones y novedades según la regla de la publicación', async () => {
      const antes = (await pedir(LUIS, 'get', '')).body as VariablesRespuesta;
      // Columnas que el seed no usa en ninguna regla: sirven de base para armar cada caso.
      const libres = antes.items.filter((c) => !c.enRestriccion && !c.enNovedad);
      const delTablon = (t: string) => libres.filter((c) => c.tabla === t);
      const [enRestr, enNov, otroTablon, eliminada, apagada] = [
        delTablon('CLIENTE')[0]!,
        delTablon('CLIENTE')[1]!,
        delTablon('CLIENTE')[2]!,
        delTablon('CLIENTE')[3]!,
        delTablon('CLIENTE')[4]!,
      ];
      const regla = async (
        etapa: string,
        grupo: string,
        columna: string,
        opciones: { eliminado?: boolean; activo?: boolean } = {},
      ) => {
        const id = randomUUID();
        await spanner.runInTransaction(async (tx) => {
          await tx.ejecutar(
            `INSERT INTO mantenedor_config.filtro (id, etapa, grupo, nombre, codigos, tipo, definicion, orden, activo, valor, version,
                                 actualizado_por, actualizado_nombre, actualizado_en, eliminado)
             VALUES (@id, @etapa, @grupo, @columna, [@columna], 'literal', JSON '{}', 9999, @activo, JSON '{}', 1,
                     'prueba', 'Prueba', PENDING_COMMIT_TIMESTAMP(), @eliminado)`,
            {
              id,
              etapa,
              grupo,
              columna,
              activo: opciones.activo ?? true,
              eliminado: opciones.eliminado ?? false,
            },
          );
        });
      };
      await regla('RESTRICCION', 'cmf', enRestr.columna);
      await regla('NOVEDAD', 'CLIENTE', enNov.columna);
      await regla('NOVEDAD', 'BANCO', otroTablon.columna);
      await regla('RESTRICCION', 'cmf', eliminada.columna, { eliminado: true });
      await regla('RESTRICCION', 'cmf', apagada.columna, { activo: false });

      const despues = (await pedir(LUIS, 'get', '?tabla=CLIENTE')).body as VariablesRespuesta;
      const uso = (nombre: string) => {
        const c = despues.items.find((i) => i.columna === nombre)!;
        return [c.enRestriccion, c.enNovedad];
      };
      expect(uso(enRestr.columna)).toEqual([true, false]);
      expect(uso(enNov.columna)).toEqual([false, true]);
      expect(uso(otroTablon.columna)).toEqual([false, false]);
      expect(uso(eliminada.columna)).toEqual([false, false]);
      expect(uso(apagada.columna)).toEqual([true, false]);
    });

    it('uso filtra por con, sin, restriccion y novedad, y se combina con tabla y q', async () => {
      const lista = async (consulta: string) => (await pedir(LUIS, 'get', consulta)).body as VariablesRespuesta;
      const todas = (await lista('')).items;
      const claves = (items: VariablesRespuesta['items']) => items.map((c) => `${c.tabla}/${c.columna}`);
      const esperadas = (f: (c: VariablesRespuesta['items'][number]) => boolean) => claves(todas.filter(f));

      const con = await lista('?uso=con');
      const sin = await lista('?uso=sin');
      const restriccion = await lista('?uso=restriccion');
      const novedad = await lista('?uso=novedad');
      expect(claves(con.items)).toEqual(esperadas((c) => c.enRestriccion || c.enNovedad));
      expect(claves(sin.items)).toEqual(esperadas((c) => !c.enRestriccion && !c.enNovedad));
      expect(claves(restriccion.items)).toEqual(esperadas((c) => c.enRestriccion));
      expect(claves(novedad.items)).toEqual(esperadas((c) => c.enNovedad));
      expect(con.total + sin.total).toBe(388);
      expect(con.total).toBeGreaterThan(0);
      expect(sin.total).toBeGreaterThan(0);
      expect(restriccion.items.length).toBeGreaterThan(0);
      expect(novedad.items.length).toBeGreaterThan(0);
      // El conteo por tablón sigue siendo el de toda la metadata.
      expect(sin.tablas.reduce((n, t) => n + t.total, 0)).toBe(388);

      const combinado = await lista('?uso=sin&tabla=BANCO&q=fecha');
      expect(claves(combinado.items)).toEqual(
        esperadas(
          (c) =>
            !c.enRestriccion &&
            !c.enNovedad &&
            c.tabla === 'BANCO' &&
            (c.columna.toLowerCase().includes('fecha') || (c.descripcion ?? '').toLowerCase().includes('fecha')),
        ),
      );
      expect(combinado.total).toBeGreaterThan(0);

      const malo = await pedir(LUIS, 'get', `?uso=${encodeURIComponent("sin';--")}`);
      expect(malo.status).toBe(400);
    });

    it('un tablón con caracteres inválidos da 400; uno inexistente da lista vacía', async () => {
      const malo = await pedir(LUIS, 'get', `?tabla=${encodeURIComponent("CMF';--")}`);
      expect(malo.status).toBe(400);
      expect((malo.body as ValidacionRespuesta).code).toBe('VALIDACION');
      const vacio = (await pedir(LUIS, 'get', '?tabla=NO_EXISTE')).body as VariablesRespuesta;
      expect(vacio.total).toBe(0);
    });
  });

  describe('descripciones de las columnas de restricciones', () => {
    const descripciones = async (correo: string) => {
      const res = await pedir(correo, 'get', '/descripciones');
      expect(res.status).toBe(200);
      return (res.body as DescripcionesColumnasRespuesta).descripciones;
    };

    it('Editor y Lector reciben 200, GET /variables sigue dando 403 a Editor y sin sesión es 401', async () => {
      for (const correo of [LUIS, PEDRO, CARLA])
        expect(Object.keys(await descripciones(correo)).length).toBeGreaterThan(0);
      expect((await pedir(PEDRO, 'get', '')).status).toBe(403);
      await request(app.getHttpServer()).get('/api/v1/variables/descripciones').expect(401);
    });

    it('trae solo columnas de restricciones, omite las nulas y usa el primer tablón alfabético', async () => {
      const metadata = (tabla: string, columna: string, descripcion: string | null) => ({
        NOMBRE_TABLA: tabla,
        NOMBRE_COLUMNA: columna,
        POSICION: 1,
        TIPO_DATO_BQ: 'STRING',
        ES_ANULABLE: true,
        DESCRIPCION_COLUMNA: descripcion,
        FECHA_CARGA: null,
      });
      await base.database
        .table('mantenedor_propuesta.METADATA_TABLONES_ORIGINACION')
        .insert([
          metadata('ZZ_TEST', 'COL_DESC_MULTI', 'Descripción de ZZ'),
          metadata('AA_TEST', 'COL_DESC_MULTI', 'Descripción de AA'),
          metadata('AA_TEST', 'COL_DESC_NULA', null),
          metadata('AA_TEST', 'COL_DESC_VACIA', '  '),
          metadata('AA_TEST', 'COL_SOLO_NOVEDAD', 'Solo en una novedad'),
        ]);
      const regla = async (etapa: string, columna: string) => {
        await spanner.runInTransaction(async (tx) => {
          await tx.ejecutar(
            `INSERT INTO mantenedor_config.filtro (id, etapa, grupo, nombre, codigos, tipo, definicion, orden, activo, valor, version,
                                 actualizado_por, actualizado_nombre, actualizado_en, eliminado)
             VALUES (@id, @etapa, 'cmf', @columna, [@columna], 'literal', JSON '{}', 9999, TRUE, JSON '{}', 1,
                     'prueba', 'Prueba', PENDING_COMMIT_TIMESTAMP(), FALSE)`,
            { id: randomUUID(), etapa, columna },
          );
        });
      };
      await regla('RESTRICCION', 'COL_DESC_MULTI');
      await regla('RESTRICCION', 'COL_DESC_NULA');
      await regla('RESTRICCION', 'COL_DESC_VACIA');
      await regla('NOVEDAD', 'COL_SOLO_NOVEDAD');

      const resultado = await descripciones(PEDRO);
      expect(resultado['COL_DESC_MULTI']).toBe('Descripción de AA');
      expect(resultado).not.toHaveProperty('COL_DESC_NULA');
      expect(resultado).not.toHaveProperty('COL_DESC_VACIA');
      expect(resultado).not.toHaveProperty('COL_SOLO_NOVEDAD');
      // Todas las claves son columnas de restricciones.
      const enRestriccion = new Set(
        ((await pedir(LUIS, 'get', '?uso=restriccion')).body as VariablesRespuesta).items.map((c) => c.columna),
      );
      for (const columna of Object.keys(resultado)) expect(enRestriccion.has(columna)).toBe(true);
      expect(Object.values(resultado).every((d) => d.trim() !== '')).toBe(true);
    });
  });

  describe('registro de actividad', () => {
    it('un evento antiguo de variable sigue apareciendo con su código, aunque la tabla ya no exista', async () => {
      const loteId = randomUUID();
      const id = randomUUID();
      await spanner.runInTransaction(async (tx) => {
        await tx.ejecutar(
          `INSERT INTO mantenedor_config.lote_cambio (id, config_version, usuario, usuario_nombre, rol, cantidad, commit_ts)
           VALUES (@loteId, 1, 'luis.perez@demo.local', 'Luis Pérez', 'Admin', 2, PENDING_COMMIT_TIMESTAMP())`,
          { loteId },
        );
        await tx.ejecutar(
          `INSERT INTO mantenedor_config.auditoria (id, lote_id, entidad, entidad_id, seccion, accion, antes, despues, version, usuario,
                                  usuario_nombre, rol, commit_ts)
           VALUES (@id, @loteId, 'variable', @id, 'variables', 'crear', NULL,
                   JSON '{"codigo":"VAR_ANTIGUA_UNO","nombre":"Nombre viejo"}', 1, 'luis.perez@demo.local',
                   'Luis Pérez', 'Admin', PENDING_COMMIT_TIMESTAMP())`,
          { id, loteId },
        );
        await tx.ejecutar(
          `INSERT INTO mantenedor_config.auditoria (id, lote_id, entidad, entidad_id, seccion, accion, antes, despues, version, usuario,
                                  usuario_nombre, rol, commit_ts)
           VALUES (@id2, @loteId, 'variable', @id2, 'variables', 'eliminar', JSON '{"codigo":"VAR_ANTIGUA_DOS"}', NULL, 2,
                   'luis.perez@demo.local', 'Luis Pérez', 'Admin', PENDING_COMMIT_TIMESTAMP())`,
          { id2: randomUUID(), loteId },
        );
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/actividad?seccion=variables&tamano=50')
        .set('Authorization', `Bearer ${await token(CARLA)}`);
      expect(res.status).toBe(200);
      const { items } = res.body as ActividadRespuesta;
      const mios = items.filter((e) => e.loteId === loteId);
      expect(mios.map((e) => e.nombre).sort()).toEqual(['VAR_ANTIGUA_DOS', 'VAR_ANTIGUA_UNO']);
      expect(mios.map((e) => e.detalle).sort()).toEqual(['VAR_ANTIGUA_DOS: Eliminada', 'VAR_ANTIGUA_UNO: Creada']);
    });
  });
});

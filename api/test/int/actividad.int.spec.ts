import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hoyISO, type ActividadRespuesta, type Evento } from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { generarDatosDemo } from '../../../db/seed/demo.ts';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { SPANNER_CONFIG } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

const ANA = 'ana.rojas@demo.local';
const CARLA = 'carla.munoz@demo.local'; // Lector

/** RUT ficticio: vive solo en `auditoria.entidad_id` de la fila de excepción sembrada. */
const RUT_PRUEBA = '154328769';

/** Detalle de los eventos de proceso (los demás cambios llevan el nombre del ítem, que esta prueba no replica). */
const TEXTO_PROCESO: Record<string, string> = {
  detener: 'Proceso detenido (risk-start)',
  reactivar: 'Proceso reactivado',
};

/** Evento esperado, calculado directamente desde los datos sembrados (sin pasar por el SQL de la API). */
interface Esperado {
  id: string;
  tipo: Evento['tipo'];
  en: Date;
  usuario: string;
  usuarioNombre: string;
  seccion: string | null;
  texto: string; // detalle + usuario, en minúscula (para contrastar `q`)
}

describe('GET /actividad contra Spanner (emulador, base temporal con datos de demo)', () => {
  let base: BaseTemporal;
  let app: INestApplication;
  let token = '';
  let tokenLector = '';
  let esperados: Esperado[] = [];

  const pedir = (consulta: string, bearer = token) =>
    request(app.getHttpServer()).get(`/api/v1/actividad${consulta}`).set('Authorization', `Bearer ${bearer}`);
  const listar = async (consulta: string): Promise<ActividadRespuesta> => {
    const res = await pedir(consulta);
    expect(res.status).toBe(200);
    return res.body as ActividadRespuesta;
  };
  /** Todas las páginas de una consulta, en orden. */
  const todas = async (consulta: string, tamano = 40): Promise<Evento[]> => {
    const primera = await listar(`?${consulta}&tamano=${tamano}`);
    const items = [...primera.items];
    for (let p = 2; items.length < primera.total; p++)
      items.push(...(await listar(`?${consulta}&tamano=${tamano}&pagina=${p}`)).items);
    return items;
  };
  const ids = (lista: readonly { id: string }[]): string[] => lista.map((e) => e.id);
  /** Esperados que cumplen `f`, en el orden de la API: fecha descendente y, a igualdad, id descendente. */
  const esperadosDonde = (f: (e: Esperado) => boolean = () => true): Esperado[] =>
    esperados.filter(f).sort((a, b) => b.en.getTime() - a.en.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const diaDe = (e: Esperado): string => hoyISO(e.en);

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    const datos = generarDatosDemo('2026-11-10');
    // Borde de día: 23:30 del 8-nov en Santiago (UTC-3) es ya 9-nov en UTC.
    const borde = {
      id: 'x-borde-sesion',
      usuario: ANA,
      usuario_nombre: 'Ana Rojas',
      inicio: new Date('2026-11-09T02:30:00.000Z'),
    };
    const sesiones = [...datos.sesiones, borde];
    const lotesExtra = [
      {
        id: 'x-lote-rut',
        config_version: 999,
        usuario: ANA,
        usuario_nombre: 'Ana Rojas',
        rol: 'Editor',
        comentario: null,
        cantidad: 1,
        notificado_en: null,
        commit_ts: new Date('2026-11-09T15:00:00.000Z'),
      },
    ];
    const auditoriaRut = {
      id: 'x-aud-rut',
      lote_id: 'x-lote-rut',
      entidad: 'excepcion_rut',
      entidad_id: RUT_PRUEBA,
      seccion: 'excepciones',
      accion: 'crear',
      antes: null,
      despues: JSON.stringify({ tipo: 'SIEMPRE', motivo: 'Piloto comercial', vigenteHasta: null }),
      version: 1,
      usuario: ANA,
      usuario_nombre: 'Ana Rojas',
      rol: 'Editor',
      comentario: null,
      sobrescribio: null,
      commit_ts: new Date('2026-11-09T15:00:00.000Z'),
    };
    const insertar = async (tabla: string, filas: object[]): Promise<void> => {
      for (let i = 0; i < filas.length; i += 300) {
        await base.database.runTransactionAsync(async (tx) => {
          tx.insert(`mantenedor_config.${tabla}`, filas.slice(i, i + 300));
          await tx.commit();
        });
      }
    };
    await insertar('sesion_log', sesiones);
    await insertar('lote_cambio', [...datos.lotes, ...lotesExtra]);
    await insertar('auditoria', [...datos.auditorias, auditoriaRut]);
    await insertar('ejecucion_proceso', datos.ejecuciones);

    esperados = [
      ...sesiones.map((s) => ({
        id: s.id,
        tipo: 'sesion' as const,
        en: s.inicio,
        usuario: s.usuario,
        usuarioNombre: s.usuario_nombre,
        seccion: null,
        texto: `ingreso con cuenta corporativa (entra id) ${s.usuario} ${s.usuario_nombre}`.toLowerCase(),
      })),
      ...[...datos.auditorias, auditoriaRut].map((a) => ({
        id: a.id,
        tipo: (a.sobrescribio !== null
          ? 'conflicto'
          : a.seccion === 'proceso'
            ? 'proceso'
            : 'cambio') as Evento['tipo'],
        en: a.commit_ts,
        usuario: a.usuario,
        usuarioNombre: a.usuario_nombre,
        seccion: a.seccion,
        texto: `${a.usuario} ${a.usuario_nombre} ${TEXTO_PROCESO[a.accion] ?? ''}`.toLowerCase(),
      })),
      ...datos.ejecuciones.map((e) => ({
        id: e.id,
        tipo: 'ejecucion' as const,
        en: e.inicio,
        usuario: 'Sistema',
        usuarioNombre: 'Sistema',
        seccion: null,
        texto: `${e.detalle} sistema`.toLowerCase(),
      })),
    ];

    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();

    const emitir = async (correo: string): Promise<string> => {
      const res = await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo });
      return (res.body as { token: string }).token;
    };
    token = await emitir(ANA);
    tokenLector = await emitir(CARLA);
  });

  afterAll(async () => {
    await app?.close();
    await base?.borrar();
  });

  it('sin token responde 401; el Lector también puede consultar', async () => {
    await request(app.getHttpServer()).get('/api/v1/actividad').expect(401);
    const res = await pedir('', tokenLector);
    expect(res.status).toBe(200);
  });

  it('sin filtros: total correcto, orden descendente por fecha y las tres fuentes unidas', async () => {
    const todo = esperadosDonde();
    const r = await listar('?tamano=200');
    expect(r.total).toBe(todo.length);
    expect(r.pagina).toBe(1);
    expect(r.tamano).toBe(200);
    expect(ids(r.items)).toEqual(ids(todo.slice(0, 200)));
    const fechas = r.items.map((e) => new Date(e.en).getTime());
    expect(fechas).toEqual([...fechas].sort((a, b) => b - a));
    const tipos = new Set((await todas('')).map((e) => e.tipo));
    expect([...tipos].sort()).toEqual(['cambio', 'conflicto', 'ejecucion', 'proceso', 'sesion']);
  });

  it('paginación: las páginas suman el total sin repetir ni saltar eventos', async () => {
    const todo = esperadosDonde();
    const p1 = await listar('?tamano=15&pagina=1');
    const p2 = await listar('?tamano=15&pagina=2');
    expect(p1.items).toHaveLength(15);
    expect(p1.total).toBe(todo.length);
    expect(p2.total).toBe(todo.length);
    expect(ids(p2.items)).toEqual(ids(todo.slice(15, 30)));
    const ultima = Math.ceil(todo.length / 15);
    const pU = await listar(`?tamano=15&pagina=${ultima}`);
    expect(pU.items).toHaveLength(todo.length - (ultima - 1) * 15);
    const fuera = await listar(`?tamano=15&pagina=${ultima + 1}`);
    expect(fuera.items).toEqual([]);
    expect(fuera.total).toBe(todo.length);
    expect(ids(await todas('', 15))).toEqual(ids(todo));
  });

  it.each(['cambio', 'conflicto', 'proceso', 'ejecucion', 'sesion'] as const)('filtro por tipo=%s', async (tipo) => {
    const esperado = esperadosDonde((e) => e.tipo === tipo);
    expect(esperado.length).toBeGreaterThan(0);
    const r = await listar(`?tipo=${tipo}&tamano=200`);
    expect(r.total).toBe(esperado.length);
    expect(ids(r.items)).toEqual(ids(esperado.slice(0, 200)));
    expect(r.items.every((e) => e.tipo === tipo)).toBe(true);
  });

  it('filtro por usuario (correo o nombre) y por "Sistema" para las ejecuciones', async () => {
    const deAna = esperadosDonde((e) => e.usuario === ANA);
    expect(deAna.length).toBeGreaterThan(0);
    expect(ids(await todas(`usuario=${encodeURIComponent(ANA)}`))).toEqual(ids(deAna));
    expect(ids(await todas(`usuario=${encodeURIComponent('Ana Rojas')}`))).toEqual(ids(deAna));

    const sistema = esperadosDonde((e) => e.usuario === 'Sistema');
    const r = await listar('?usuario=Sistema&tamano=200');
    expect(r.total).toBe(sistema.length);
    expect(r.items.every((e) => e.tipo === 'ejecucion')).toBe(true);
  });

  it.each(['restricciones', 'novedades', 'parametros', 'proceso', 'excepciones'] as const)(
    'filtro por sección=%s',
    async (seccion) => {
      const esperado = esperadosDonde((e) => e.seccion === seccion);
      expect(esperado.length).toBeGreaterThan(0);
      const r = await listar(`?seccion=${seccion}&tamano=200`);
      expect(r.total).toBe(esperado.length);
      expect(ids(r.items)).toEqual(ids(esperado.slice(0, 200)));
    },
  );

  it('combina tipo, usuario y sección', async () => {
    const esperado = esperadosDonde((e) => e.tipo === 'cambio' && e.seccion === 'restricciones' && e.usuario === ANA);
    const r = await listar(`?tipo=cambio&seccion=restricciones&usuario=${encodeURIComponent(ANA)}&tamano=200`);
    expect(r.total).toBe(esperado.length);
    expect(ids(r.items)).toEqual(ids(esperado.slice(0, 200)));
  });

  it('búsqueda por texto: detalle, nombre y usuario, sin distinguir mayúsculas', async () => {
    for (const q of ['Experian', 'reactivado', 'detenido', 'RECHAZADO por sftp', 'luis.perez']) {
      const esperado = esperadosDonde((e) => e.texto.includes(q.toLowerCase()));
      expect(esperado.length, q).toBeGreaterThan(0);
      const r = await listar(`?q=${encodeURIComponent(q)}&tamano=200`);
      expect(r.total, q).toBe(esperado.length);
      expect(ids(r.items), q).toEqual(ids(esperado.slice(0, 200)));
    }
    // Buscar por el nombre de un ítem (viene de `filtro.nombre`) encuentra sus cambios.
    const unCambio = (await listar('?tipo=cambio&tamano=1')).items[0]!;
    const porNombre = await listar(`?q=${encodeURIComponent(unCambio.nombre!)}&tamano=200`);
    expect(ids(porNombre.items)).toContain(unCambio.id);
    expect(porNombre.items.every((e) => e.detalle!.toLowerCase().includes(unCambio.nombre!.toLowerCase()))).toBe(true);
  });

  it('el texto de búsqueda no actúa como comodín de LIKE', async () => {
    expect((await listar('?q=%25')).total).toBe(0);
    // Sin escapar, `b_o` calzaría con "BCO_DEU_..." (el `_` valdría por cualquier carácter).
    expect((await listar('?q=b_o')).total).toBe(0);
    expect((await listar('?q=bco_deu_con')).total).toBeGreaterThan(0);
    expect((await listar('?q=zzz-no-existe')).total).toBe(0);
  });

  it('rango de fechas en America/Santiago, ambos días incluidos', async () => {
    const dentro = (d: string, h: string) => (e: Esperado) => diaDe(e) >= d && diaDe(e) <= h;
    // Entre mayo y noviembre Chile cambia de UTC-4 a UTC-3: se cubre el cambio de hora.
    for (const [d, h] of [
      ['2026-08-15', '2026-09-20'],
      ['2026-10-01', '2026-10-31'],
      ['2026-11-10', '2026-11-10'],
    ] as const) {
      const esperado = esperadosDonde(dentro(d, h));
      const r = await listar(`?desde=${d}&hasta=${h}&tamano=200`);
      expect(r.total, `${d}..${h}`).toBe(esperado.length);
      expect(ids(r.items), `${d}..${h}`).toEqual(ids(esperado.slice(0, 200)));
    }
    expect((await listar('?desde=2026-11-11')).total).toBe(0);
    expect((await listar('?hasta=2000-01-01')).total).toBe(0);
  });

  it('un evento de las 23:30 hora de Chile cuenta en su día local, no en el día UTC', async () => {
    const del8 = await listar('?desde=2026-11-08&hasta=2026-11-08&tamano=200');
    const del9 = await listar('?desde=2026-11-09&hasta=2026-11-09&tamano=200');
    expect(ids(del8.items)).toContain('x-borde-sesion');
    expect(ids(del9.items)).not.toContain('x-borde-sesion');
  });

  it('el evento trae los campos del contrato: cambio, conflicto, proceso, ejecución y sesión', async () => {
    const cambio = (await listar('?tipo=cambio&tamano=1')).items[0]!;
    expect(cambio).toMatchObject({
      tipo: 'cambio',
      usuarioNombre: expect.any(String),
      loteId: expect.stringMatching(/^dem-lot-/),
    });
    expect(cambio.nombre).toBeTruthy();
    expect(cambio.detalle).toMatch(/^.+: (Activada|Desactivada|Valor modificado)$/);
    expect(cambio.sobrescribio).toBeNull();
    expect(cambio.version).toBeGreaterThan(0);

    const conflicto = (await listar('?tipo=conflicto&tamano=1')).items[0]!;
    expect(conflicto.sobrescribio).toEqual(expect.any(String));
    expect(conflicto.detalle).toContain(`conservó su versión sobre la de ${conflicto.sobrescribio}`);

    const proceso = (await todas('tipo=proceso')).map((e) => e.detalle);
    expect(proceso).toContain('Proceso detenido (risk-start)');
    expect(proceso).toContain('Proceso reactivado');

    const ejecucion = (await listar('?tipo=ejecucion&tamano=1')).items[0]!;
    expect(ejecucion).toMatchObject({ usuario: 'Sistema', usuarioNombre: 'Sistema', seccion: null, loteId: null });
    expect(['ok', 'error', 'detenida']).toContain(ejecucion.accion);
    expect(ejecucion.nombre).toMatch(/^Novedades (clientes|todos)$/);
    expect(ejecucion.detalle).toContain(ejecucion.nombre!);

    const sesion = (await listar('?tipo=sesion&tamano=1')).items[0]!;
    expect(sesion).toMatchObject({
      tipo: 'sesion',
      seccion: null,
      detalle: 'Ingreso con cuenta corporativa (Entra ID)',
    });
  });

  it('el RUT de una excepción no aparece en la respuesta ni se encuentra con q', async () => {
    const delRut = await listar('?seccion=excepciones');
    expect(delRut.total).toBe(1);
    expect(delRut.items[0]).toMatchObject({
      id: 'x-aud-rut',
      tipo: 'cambio',
      nombre: 'Excepción por RUT',
      detalle: 'Excepción por RUT agregada',
      entidadId: null,
    });
    const todo = JSON.stringify(await todas(''));
    expect(todo).not.toContain(RUT_PRUEBA);
    expect(todo).not.toContain('15432876');

    expect((await listar(`?q=${RUT_PRUEBA}`)).total).toBe(0);
    expect((await listar('?q=15432876')).total).toBe(0);
    expect((await listar('?q=15.432.876')).total).toBe(0);
  });

  it('valida la consulta con el esquema: 400 ante valores inválidos', async () => {
    for (const consulta of [
      '?tipo=otro',
      '?seccion=sistema',
      '?desde=ayer',
      '?desde=2026-11-02&hasta=2026-11-01',
      '?pagina=0',
      '?tamano=0',
      '?tamano=201',
      '?pagina=abc',
    ]) {
      const res = await pedir(consulta);
      expect(res.status, consulta).toBe(400);
    }
  });
});

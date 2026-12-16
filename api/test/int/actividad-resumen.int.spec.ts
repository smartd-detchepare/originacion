import type { INestApplication } from '@nestjs/common';
import { Spanner } from '@google-cloud/spanner';
import { Test } from '@nestjs/testing';
import type { ResumenRespuesta } from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
const LUIS = 'luis.perez@demo.local';
const CARLA = 'carla.munoz@demo.local'; // Lector
const ALVARO = 'alvaro.retirado@demo.local'; // inactivo, pero con historia
const NOMBRE: Record<string, string> = {
  [ANA]: 'Ana Rojas',
  [LUIS]: 'Luis Pérez',
  [CARLA]: 'Carla Muñoz',
  [ALVARO]: 'Álvaro Retirado',
};

/** RUT ficticio: vive solo en `auditoria.entidad_id` de la fila de excepción. */
const RUT_PRUEBA = '154328769';

/*
 * Datos fijos. Período de la prueba: 2026-09-01 a 2026-09-07 (7 días, de Santiago). Período anterior de igual
 * largo: 2026-08-25 a 2026-08-31. Chile está en UTC-4 hasta las 24:00 del sáb 5-sep-2026; después pasa a UTC-3
 * (a las 00:00 del 6-sep los relojes saltan a 01:00). Por eso:
 *   - 2026-09-06T03:30Z  = 5-sep 23:30 (UTC-4): en UTC ya es 6-sep, en Santiago sigue siendo 5-sep.
 *   - 2026-09-06T04:00Z  = 6-sep 01:00 (UTC-3): primer instante de la hora nueva, ya es 6-sep.
 *   - 2026-09-08T02:59:59Z = 7-sep 23:59:59 (UTC-3): último segundo del período.
 *   - 2026-09-01T04:00Z = 1-sep 00:00 (UTC-4): primer instante del período; un segundo antes es 31-ago.
 */
interface FilaAud {
  en: string;
  usuario: string;
  seccion: 'restricciones' | 'novedades' | 'parametros' | 'proceso' | 'excepciones';
  accion?: string;
  sobrescribio?: string;
  entidad?: string;
  entidadId?: string;
}

const AUDITORIA: FilaAud[] = [
  // --- Período (1 al 7 de septiembre) ---
  { en: '2026-09-01T04:00:00Z', usuario: ANA, seccion: 'restricciones' }, //            1-sep   cambio
  { en: '2026-09-02T15:00:00Z', usuario: ANA, seccion: 'novedades' }, //                2-sep   cambio
  { en: '2026-09-02T16:00:00Z', usuario: LUIS, seccion: 'restricciones' }, //           2-sep   cambio
  { en: '2026-09-02T17:00:00Z', usuario: LUIS, seccion: 'parametros', sobrescribio: 'Ana Rojas v3' }, // 2-sep conflicto
  { en: '2026-09-03T15:00:00Z', usuario: LUIS, seccion: 'proceso', accion: 'detener' }, // 3-sep proceso: NO es cambio
  { en: '2026-09-06T03:30:00Z', usuario: ANA, seccion: 'restricciones' }, //            5-sep 23:30 cambio
  { en: '2026-09-06T03:59:59Z', usuario: LUIS, seccion: 'novedades' }, //               5-sep 23:59 cambio
  {
    en: '2026-09-06T04:00:00Z',
    usuario: ANA,
    seccion: 'excepciones',
    entidad: 'excepcion_rut',
    entidadId: RUT_PRUEBA,
  }, //                                                                                 6-sep   cambio (excepciones)
  { en: '2026-09-08T02:59:59Z', usuario: ANA, seccion: 'parametros' }, //              7-sep 23:59 cambio
  // --- Fuera de ambos períodos ---
  { en: '2026-09-08T03:00:00Z', usuario: ANA, seccion: 'restricciones' }, //            8-sep 00:00 (después)
  { en: '2026-08-25T03:59:59Z', usuario: CARLA, seccion: 'restricciones' }, //          24-ago 23:59 (antes)
  // --- Período anterior (25 al 31 de agosto) ---
  { en: '2026-08-25T04:00:00Z', usuario: LUIS, seccion: 'restricciones' }, //           25-ago  cambio
  { en: '2026-08-27T15:00:00Z', usuario: LUIS, seccion: 'novedades' }, //               27-ago  cambio
  { en: '2026-08-28T15:00:00Z', usuario: CARLA, seccion: 'restricciones', sobrescribio: 'Luis Pérez v2' }, // 28-ago conflicto
  { en: '2026-09-01T03:59:59Z', usuario: CARLA, seccion: 'parametros' }, //              31-ago 23:59 cambio
  // --- Mucho antes de ambos períodos: solo da historia a un usuario hoy inactivo ---
  { en: '2026-01-10T15:00:00Z', usuario: ALVARO, seccion: 'restricciones' },
];

interface FilaEj {
  fecha: string;
  inicio: string;
  resultado: 'ok' | 'error' | 'detenida';
  detalle: string;
}

const EJECUCIONES: FilaEj[] = [
  // --- Período ---
  { fecha: '2026-09-01', inicio: '2026-09-02T00:05:00Z', resultado: 'ok', detalle: 'Novedades clientes · v10' }, //   1-sep 20:05
  { fecha: '2026-09-02', inicio: '2026-09-03T00:10:00Z', resultado: 'ok', detalle: 'Novedades clientes · v11' }, //   2-sep 20:10
  { fecha: '2026-09-03', inicio: '2026-09-04T00:10:00Z', resultado: 'error', detalle: 'Experian no respondió' }, //  3-sep 20:10
  { fecha: '2026-09-04', inicio: '2026-09-05T00:10:00Z', resultado: 'detenida', detalle: 'proceso detenido' }, //     4-sep 20:10
  { fecha: '2026-09-05', inicio: '2026-09-06T01:05:00Z', resultado: 'ok', detalle: 'primera del 5-sep' }, //          5-sep 21:05
  { fecha: '2026-09-05', inicio: '2026-09-06T02:00:00Z', resultado: 'error', detalle: 'reintento del 5-sep' }, //    5-sep 22:00 (la última manda)
  { fecha: '2026-09-07', inicio: '2026-09-08T02:30:00Z', resultado: 'ok', detalle: 'Novedades clientes · v14' }, //  7-sep 23:30 (UTC: 8-sep)
  // --- Período anterior ---
  { fecha: '2026-08-25', inicio: '2026-08-26T00:05:00Z', resultado: 'ok', detalle: 'a' }, //                         25-ago
  { fecha: '2026-08-26', inicio: '2026-08-27T00:05:00Z', resultado: 'ok', detalle: 'b' }, //                         26-ago
  { fecha: '2026-08-27', inicio: '2026-08-28T00:05:00Z', resultado: 'error', detalle: 'c' }, //                      27-ago
  { fecha: '2026-08-28', inicio: '2026-08-29T00:05:00Z', resultado: 'ok', detalle: 'd' }, //                         28-ago
  { fecha: '2026-08-31', inicio: '2026-09-01T03:30:00Z', resultado: 'ok', detalle: 'e' }, //                         31-ago 23:30 (UTC: 1-sep)
];

describe('GET /actividad/resumen contra Spanner (emulador, datos fijos)', () => {
  let base: BaseTemporal;
  let app: INestApplication;
  let token = '';
  let tokenLector = '';

  const pedir = (consulta: string, bearer = token) =>
    request(app.getHttpServer()).get(`/api/v1/actividad/resumen${consulta}`).set('Authorization', `Bearer ${bearer}`);
  const resumen = async (desde: string, hasta: string): Promise<ResumenRespuesta> => {
    const res = await pedir(`?desde=${desde}&hasta=${hasta}`);
    expect(res.status).toBe(200);
    return res.body as ResumenRespuesta;
  };

  beforeAll(async () => {
    base = await crearBaseTemporal();
    const auditoria = AUDITORIA.map((a, i) => ({
      id: `r-aud-${String(i).padStart(2, '0')}`,
      lote_id: `r-lote-${i}`,
      entidad: a.entidad ?? 'filtro',
      entidad_id: a.entidadId ?? `r_item_${i}`,
      seccion: a.seccion,
      accion: a.accion ?? 'editar',
      antes: null,
      despues: null,
      version: 2,
      usuario: a.usuario,
      usuario_nombre: NOMBRE[a.usuario],
      rol: 'Editor',
      comentario: null,
      sobrescribio: a.sobrescribio ?? null,
      commit_ts: new Date(a.en),
    }));
    const ejecuciones = EJECUCIONES.map((e, i) => ({
      id: `r-ej-${String(i).padStart(2, '0')}`,
      fecha: e.fecha,
      tipo: 'DIARIA_CLIENTES',
      full_client: false,
      resultado: e.resultado,
      config_version: 10,
      detalle: e.detalle,
      inicio: new Date(e.inicio),
      fin: null,
    }));
    // Los ingresos de sesión no son cambios: no deben alterar ningún número.
    const sesiones = [
      { id: 'r-ses-1', usuario: ANA, usuario_nombre: 'Ana Rojas', inicio: new Date('2026-09-02T12:00:00Z') },
      { id: 'r-ses-2', usuario: CARLA, usuario_nombre: 'Carla Muñoz', inicio: new Date('2026-09-04T12:00:00Z') },
    ];
    const inactivo = (correo: string, nombre: string) => ({
      id: `r-usr-${correo}`,
      correo,
      nombre,
      rol: 'Editor',
      activo: false,
      version: 1,
      creado_en: Spanner.COMMIT_TIMESTAMP,
      actualizado_en: Spanner.COMMIT_TIMESTAMP,
      actualizado_por: 'prueba',
    });
    await base.database.runTransactionAsync(async (tx) => {
      // Inactivos: uno con historia (Álvaro) y otro sin ninguna (Zoe, no debe salir en `usuarios`).
      tx.insert('mantenedor_config.usuario', [
        inactivo(ALVARO, 'Álvaro Retirado'),
        inactivo('zoe.inactiva@demo.local', 'Zoe Inactiva'),
      ]);
      tx.insert('mantenedor_config.auditoria', auditoria);
      tx.insert('mantenedor_config.ejecucion_proceso', ejecuciones);
      tx.insert('mantenedor_config.sesion_log', sesiones);
      await tx.commit();
    });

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
    await request(app.getHttpServer()).get('/api/v1/actividad/resumen?desde=2026-09-01&hasta=2026-09-07').expect(401);
    const res = await pedir('?desde=2026-09-01&hasta=2026-09-07', tokenLector);
    expect(res.status).toBe(200);
  });

  it('KPI del 1 al 7 de septiembre contra el período anterior (25 al 31 de agosto), cálculo manual', async () => {
    const r = await resumen('2026-09-01', '2026-09-07');
    expect(r).toMatchObject({
      desde: '2026-09-01',
      hasta: '2026-09-07',
      dias: 7,
      anteriorDesde: '2026-08-25',
      anteriorHasta: '2026-08-31',
    });
    expect(r.kpis).toEqual({
      // Cambios (cambio + conflicto; NO proceso, ejecución ni sesión).
      // Período: 8 = 1-sep(1) + 2-sep(3, uno es conflicto) + 5-sep(2) + 6-sep(1) + 7-sep(1). La detención de proceso del 3-sep no cuenta.
      // Anterior: 4 = 25-ago, 27-ago, 28-ago (conflicto) y 31-ago 23:59. El del 24-ago 23:59 queda fuera de ambos.
      // Variación = (8 - 4) / 4 = +100 %.
      cambios: { valor: 8, anterior: 4, variacionPct: 100 },
      // Correctas. Período: 1-sep, 2-sep, 5-sep (primera) y 7-sep 23:30 = 4. Anterior: 25, 26, 28 y 31-ago 23:30 = 4. 0 %.
      ejecucionesCorrectas: { valor: 4, anterior: 4, variacionPct: 0 },
      // Con error. Período: 3-sep y el reintento del 5-sep = 2 (las dos ejecuciones del 5-sep cuentan). Anterior: 27-ago = 1. +100 %.
      ejecucionesConError: { valor: 2, anterior: 1, variacionPct: 100 },
      // No ejecutadas (detenida). Período: 4-sep = 1. Anterior: 0 → sin base de comparación: null (no Infinity).
      ejecucionesNoEjecutadas: { valor: 1, anterior: 0, variacionPct: null },
      // Analistas con cambios. Período: Ana y Luis = 2. Anterior: Luis y Carla = 2. 0 %.
      analistas: { valor: 2, anterior: 2, variacionPct: 0 },
      // Conflictos. Período: 2-sep (Luis) = 1. Anterior: 28-ago (Carla) = 1. 0 %.
      conflictos: { valor: 1, anterior: 1, variacionPct: 0 },
    });
  });

  it('series: cambios por día (borde 23:30 y cambio de hora), resultado por día, por analista y por sección', async () => {
    const r = await resumen('2026-09-01', '2026-09-07');
    // Cambios por día en Santiago: 1-sep 1 | 2-sep 3 | 3-sep 0 (proceso no cuenta) | 4-sep 0 | 5-sep 2 (23:30 y 23:59, que
    // en UTC ya son 6-sep) | 6-sep 1 (01:00, primer instante tras el salto de hora) | 7-sep 1 (23:59:59). Suma 8.
    expect(r.series.cambiosPorDia).toEqual([
      { fecha: '2026-09-01', cantidad: 1 },
      { fecha: '2026-09-02', cantidad: 3 },
      { fecha: '2026-09-03', cantidad: 0 },
      { fecha: '2026-09-04', cantidad: 0 },
      { fecha: '2026-09-05', cantidad: 2 },
      { fecha: '2026-09-06', cantidad: 1 },
      { fecha: '2026-09-07', cantidad: 1 },
    ]);
    // Resultado por día: un punto por día; el 5-sep manda la última ejecución (error, 22:00); el 6-sep no hubo;
    // el 7-sep a las 23:30 (UTC: 8-sep) cuenta como 7-sep.
    expect(r.series.ejecucionesPorDia).toEqual([
      { fecha: '2026-09-01', resultado: 'ok', detalle: 'Novedades clientes · v10' },
      { fecha: '2026-09-02', resultado: 'ok', detalle: 'Novedades clientes · v11' },
      { fecha: '2026-09-03', resultado: 'error', detalle: 'Experian no respondió' },
      { fecha: '2026-09-04', resultado: 'detenida', detalle: 'proceso detenido' },
      { fecha: '2026-09-05', resultado: 'error', detalle: 'reintento del 5-sep' },
      { fecha: '2026-09-06', resultado: null, detalle: null },
      { fecha: '2026-09-07', resultado: 'ok', detalle: 'Novedades clientes · v14' },
    ]);
    // Por analista. Ana: 1-sep, 2-sep (novedades), 5-sep 23:30, 6-sep (excepción), 7-sep = 5. Luis: 2-sep (x2: cambio y
    // conflicto) y 5-sep 23:59 = 3 (su detención de proceso no cuenta). Suma 8.
    expect(r.series.porUsuario).toEqual([
      { usuario: ANA, usuarioNombre: 'Ana Rojas', cantidad: 5 },
      { usuario: LUIS, usuarioNombre: 'Luis Pérez', cantidad: 3 },
    ]);
    // Por sección. Restricciones: 1-sep, 2-sep (Luis), 5-sep 23:30 = 3. Novedades: 2-sep (Ana), 5-sep 23:59 = 2.
    // Parámetros: 2-sep (conflicto de Luis), 7-sep = 2. Excepciones: 6-sep = 1. Suma 8 = KPI de cambios.
    expect(r.series.porSeccion).toEqual([
      { seccion: 'restricciones', cantidad: 3 },
      { seccion: 'novedades', cantidad: 2 },
      { seccion: 'parametros', cantidad: 2 },
      { seccion: 'excepciones', cantidad: 1 },
    ]);
  });

  it('un solo día (5-sep): el anterior es el 4-sep', async () => {
    const r = await resumen('2026-09-05', '2026-09-05');
    expect(r).toMatchObject({ dias: 1, anteriorDesde: '2026-09-04', anteriorHasta: '2026-09-04' });
    // 5-sep: 2 cambios; 4-sep: 0 → sin base (null). Ejecuciones del 5-sep: 1 ok y 1 error; el 4-sep: 1 detenida.
    expect(r.kpis.cambios).toEqual({ valor: 2, anterior: 0, variacionPct: null });
    expect(r.kpis.ejecucionesCorrectas).toEqual({ valor: 1, anterior: 0, variacionPct: null });
    expect(r.kpis.ejecucionesConError).toEqual({ valor: 1, anterior: 0, variacionPct: null });
    expect(r.kpis.ejecucionesNoEjecutadas).toEqual({ valor: 0, anterior: 1, variacionPct: -100 });
    expect(r.series.cambiosPorDia).toEqual([{ fecha: '2026-09-05', cantidad: 2 }]);
  });

  it('período sin datos (ni anterior): todo en cero, series con sus días y sin errores', async () => {
    const r = await resumen('2020-01-01', '2020-01-03');
    const cero = { valor: 0, anterior: 0, variacionPct: 0 };
    expect(r.dias).toBe(3);
    expect(r.kpis).toEqual({
      cambios: cero,
      ejecucionesCorrectas: cero,
      ejecucionesConError: cero,
      ejecucionesNoEjecutadas: cero,
      analistas: cero,
      conflictos: cero,
    });
    expect(r.series.cambiosPorDia).toEqual(
      ['2020-01-01', '2020-01-02', '2020-01-03'].map((fecha) => ({ fecha, cantidad: 0 })),
    );
    expect(r.series.ejecucionesPorDia).toEqual(
      ['2020-01-01', '2020-01-02', '2020-01-03'].map((fecha) => ({ fecha, resultado: null, detalle: null })),
    );
    expect(r.series.porUsuario).toEqual([]);
    expect(r.series.porSeccion).toEqual([
      { seccion: 'restricciones', cantidad: 0 },
      { seccion: 'novedades', cantidad: 0 },
      { seccion: 'parametros', cantidad: 0 },
    ]);
  });

  it('período con datos pero sin período anterior: variación nula, nunca NaN ni Infinity', async () => {
    // Período = 25 al 31 de agosto: 4 cambios, 4 correctas, 1 con error, 1 conflicto. Anterior = 18 al 24 de agosto: su
    // único dato es el cambio del 24-ago 23:59 (Carla), así que cambios = 4 contra 1 = +300 %; todo lo demás sin base.
    const r = await resumen('2026-08-25', '2026-08-31');
    expect(r.kpis.cambios).toEqual({ valor: 4, anterior: 1, variacionPct: 300 });
    expect(r.kpis.ejecucionesCorrectas).toEqual({ valor: 4, anterior: 0, variacionPct: null });
    expect(r.kpis.ejecucionesConError).toEqual({ valor: 1, anterior: 0, variacionPct: null });
    expect(r.kpis.conflictos).toEqual({ valor: 1, anterior: 0, variacionPct: null });
    expect(r.kpis.ejecucionesNoEjecutadas).toEqual({ valor: 0, anterior: 0, variacionPct: 0 });
  });

  it('usuarios: activos y autores de la auditoría, ordenados, sin duplicados ni inactivos sin historia ni «Sistema»', async () => {
    // Incluye los 5 usuarios iniciales (carga real) además de los de demo.
    const esperado = [
      'Álvaro Retirado',
      'Ana Rojas',
      'Andres Peralta',
      'Carla Muñoz',
      'Cesar Garrido',
      'David Etchepare',
      'David Etchepare (externo)',
      'Ignacio Salazar',
      'Luis Pérez',
      'Pedro Soto',
    ];
    expect((await resumen('2026-09-01', '2026-09-07')).usuarios).toEqual(esperado);
    // No depende del período: sin datos en el rango, la lista es la misma.
    expect((await resumen('2020-01-01', '2020-01-03')).usuarios).toEqual(esperado);
  });

  it('el RUT no aparece en ninguna parte de la respuesta', async () => {
    const res = await pedir('?desde=2026-09-01&hasta=2026-09-07');
    expect(JSON.stringify(res.body)).not.toContain(RUT_PRUEBA);
  });

  it('valida la consulta: desde <= hasta, fechas reales, ambos obligatorios y máximo 366 días', async () => {
    for (const consulta of [
      '?desde=2026-09-07&hasta=2026-09-01',
      '?desde=2026-09-01',
      '?hasta=2026-09-01',
      '',
      '?desde=2026-13-01&hasta=2026-09-01',
      '?desde=ayer&hasta=hoy',
      '?desde=2025-01-01&hasta=2026-09-01',
    ]) {
      const res = await pedir(consulta);
      expect(res.status, consulta).toBe(400);
    }
    await pedir('?desde=2026-09-01&hasta=2026-09-01').expect(200);
  });
});

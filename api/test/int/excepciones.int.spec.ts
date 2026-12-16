import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  normRut,
  type ConflictoExcepcionesRespuesta,
  type ExcepcionesRespuesta,
  type GuardarExcepcionesRespuesta,
  type ValidacionRespuesta,
} from '@originacion/contracts';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { Reloj } from '../../src/common/reloj.js';
import { ExcepcionesRepository } from '../../src/excepciones/excepciones.repository.js';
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

// Bloqueo por defecto 23:00 a 04:00 (America/Santiago, verano = UTC-3).
const FUERA_DE_VENTANA = new Date('2026-11-10T15:30:00.000Z'); // 12:30 del 10-nov
const DENTRO_DE_VENTANA = new Date('2026-11-11T02:30:00.000Z'); // 23:30 del 10-nov
const MANANA = new Date('2026-11-11T15:30:00.000Z'); // 12:30 del 11-nov

const PEDRO = 'pedro.soto@demo.local'; // Editor
const ANA = 'ana.rojas@demo.local'; // Editor
const LUIS = 'luis.perez@demo.local'; // Admin
const CARLA = 'carla.munoz@demo.local'; // Lector

/** RUT válido (módulo 11) para un cuerpo de 7 u 8 dígitos. */
function rutDe(cuerpo: number): string {
  for (const dv of '0123456789K') {
    const r = normRut(`${cuerpo}-${dv}`);
    if (r !== null) return r;
  }
  throw new Error('imposible');
}

type Fila = Record<string, unknown>;

describe('Excepciones por RUT contra Spanner (emulador, base temporal)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;
  let ahora = FUERA_DE_VENTANA;
  const tokens = new Map<string, string>();
  let siguiente = 11_000_000;
  /** RUT válido que nadie usó todavía en esta suite. */
  const nuevoRut = (): string => rutDe(siguiente++);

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
      .post('/api/v1/excepciones/cambios')
      .set('Authorization', `Bearer ${await token(correo)}`)
      .send(cuerpo as object);
  const listar = async (correo: string, consulta = '') =>
    request(app.getHttpServer())
      .get(`/api/v1/excepciones${consulta}`)
      .set('Authorization', `Bearer ${await token(correo)}`);
  const agregarUno = async (rut: string, extra: Record<string, unknown> = {}, correo = PEDRO) => {
    const res = await guardar(correo, {
      agregar: [{ rut, tipo: 'SIEMPRE', motivo: 'Piloto comercial', vigenteHasta: null, ...extra }],
    });
    expect(res.status).toBe(200);
    return (res.body as GuardarExcepcionesRespuesta).items[0]!;
  };

  const instantanea = async (): Promise<string> => {
    const resultado: Record<string, Fila[]> = {};
    for (const t of ['excepcion_rut', 'auditoria', 'lote_cambio', 'config_estado']) {
      resultado[t] = await spanner.consultar(`SELECT * FROM mantenedor_config.${t} ORDER BY 1`);
    }
    return JSON.stringify(resultado);
  };
  const contar = async (tabla: string): Promise<number> =>
    Number((await spanner.consultar<{ n: number }>(`SELECT COUNT(*) AS n FROM mantenedor_config.${tabla}`))[0]?.n);

  /** Todo lo que la API escribe en la salida estándar y de error mientras corre `fn`. */
  const capturarSalida = async (fn: () => Promise<void>): Promise<string> => {
    let texto = '';
    const captura = (trozo: unknown): boolean => {
      texto += String(trozo);
      return true;
    };
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(captura);
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(captura);
    try {
      await fn();
    } finally {
      out.mockRestore();
      err.mockRestore();
    }
    return texto;
  };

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

  describe('POST /excepciones/cambios', () => {
    it('agregar varios RUT: filas con versión 1 y autor, un lote, una auditoría por RUT con el RUT solo en entidad_id', async () => {
      const [a, b] = [nuevoRut(), nuevoRut()];
      const lotesAntes = await contar('lote_cambio');
      const configAntes = await spanner.consultar<Fila>(`SELECT version FROM mantenedor_config.config_estado`);

      const res = await guardar(PEDRO, {
        comentario: ' Piloto de noviembre ',
        agregar: [
          { rut: a, tipo: 'SIEMPRE', motivo: 'Piloto comercial', vigenteHasta: '2026-12-31' },
          { rut: b, tipo: 'NUNCA', motivo: 'Pidió no recibir ofertas' },
        ],
      });

      expect(res.status).toBe(200);
      const cuerpo = res.body as GuardarExcepcionesRespuesta;
      expect(cuerpo.quitados).toEqual([]);
      expect(cuerpo.items.map((i) => [i.rut, i.tipo, i.version, i.vigenteHasta, i.estado, i.creadoPor])).toEqual([
        [a, 'SIEMPRE', 1, '2026-12-31', 'vigente', PEDRO],
        [b, 'NUNCA', 1, null, 'vigente', PEDRO],
      ]);
      expect(cuerpo.items[0]?.creadoNombre).toBe('Pedro Soto');

      expect(await contar('lote_cambio')).toBe(lotesAntes + 1);
      const [lote] = await spanner.consultar<Fila>('SELECT * FROM mantenedor_config.lote_cambio WHERE id = @id', {
        id: cuerpo.loteId,
      });
      expect(lote).toMatchObject({
        usuario: PEDRO,
        rol: 'Editor',
        comentario: 'Piloto de noviembre',
        notificado_en: null,
      });
      expect(Number(lote?.['cantidad'])).toBe(2);
      // Las excepciones no suben la versión global de la configuración.
      expect(await spanner.consultar<Fila>(`SELECT version FROM mantenedor_config.config_estado`)).toEqual(configAntes);

      const filas = await spanner.consultar<Fila>(
        'SELECT * FROM mantenedor_config.auditoria WHERE lote_id = @id ORDER BY entidad_id',
        {
          id: cuerpo.loteId,
        },
      );
      expect(filas.map((f) => f['entidad_id']).sort()).toEqual([a, b].sort());
      for (const f of filas) {
        expect(f).toMatchObject({
          entidad: 'excepcion_rut',
          seccion: 'excepciones',
          accion: 'crear',
          antes: null,
          usuario: PEDRO,
          comentario: 'Piloto de noviembre',
          sobrescribio: null,
        });
        expect(Number(f['version'])).toBe(1);
        // El RUT está en `entidad_id` y en ningún otro campo de la fila de auditoría.
        const sinEntidad = JSON.stringify({ ...f, entidad_id: undefined });
        expect(sinEntidad).not.toContain(f['entidad_id'] as string);
      }
      expect(filas.find((f) => f['entidad_id'] === a)?.['despues']).toEqual({
        tipo: 'SIEMPRE',
        motivo: 'Piloto comercial',
        vigenteHasta: '2026-12-31',
      });
    });

    it('editar: sube la versión, guarda antes/despues y conserva quién lo creó', async () => {
      const rut = nuevoRut();
      const creada = await agregarUno(rut, { vigenteHasta: '2026-12-31' });

      const res = await guardar(ANA, {
        editar: [{ rut, version: creada.version, tipo: 'NUNCA', motivo: 'Cambió la decisión', vigenteHasta: null }],
      });

      expect(res.status).toBe(200);
      const cuerpo = res.body as GuardarExcepcionesRespuesta;
      expect(cuerpo.items[0]).toMatchObject({
        rut,
        tipo: 'NUNCA',
        motivo: 'Cambió la decisión',
        vigenteHasta: null,
        version: 2,
        creadoPor: PEDRO,
        actualizadoPor: ANA,
      });
      const [fila] = await spanner.consultar<Fila>(`SELECT * FROM mantenedor_config.auditoria WHERE lote_id = @id`, {
        id: cuerpo.loteId,
      });
      expect(fila).toMatchObject({
        entidad_id: rut,
        accion: 'editar',
        usuario: ANA,
        antes: { tipo: 'SIEMPRE', motivo: 'Piloto comercial', vigenteHasta: '2026-12-31' },
        despues: { tipo: 'NUNCA', motivo: 'Cambió la decisión', vigenteHasta: null },
      });
      expect(Number(fila?.['version'])).toBe(2);
    });

    it('quitar: borra la fila, devuelve el RUT quitado y audita "eliminar" con el valor anterior', async () => {
      const rut = nuevoRut();
      const creada = await agregarUno(rut);

      const res = await guardar(LUIS, { quitar: [{ rut, version: creada.version }] });

      expect(res.status).toBe(200);
      const cuerpo = res.body as GuardarExcepcionesRespuesta;
      expect(cuerpo).toMatchObject({ items: [], quitados: [rut] });
      expect(
        await spanner.consultar('SELECT rut FROM mantenedor_config.excepcion_rut WHERE rut = @rut', { rut }),
      ).toEqual([]);
      const [fila] = await spanner.consultar<Fila>(`SELECT * FROM mantenedor_config.auditoria WHERE lote_id = @id`, {
        id: cuerpo.loteId,
      });
      expect(fila).toMatchObject({
        entidad_id: rut,
        accion: 'eliminar',
        usuario: LUIS,
        rol: 'Admin',
        antes: { tipo: 'SIEMPRE', motivo: 'Piloto comercial', vigenteHasta: null },
        despues: null,
      });
    });

    it('agregar, editar y quitar juntos en un solo lote', async () => {
      const [x, y, z] = [nuevoRut(), nuevoRut(), nuevoRut()];
      const ey = await agregarUno(y);
      const ez = await agregarUno(z);
      const lotesAntes = await contar('lote_cambio');

      const res = await guardar(PEDRO, {
        agregar: [{ rut: x, tipo: 'NUNCA', motivo: 'Nuevo' }],
        editar: [{ rut: y, version: ey.version, tipo: 'NUNCA', motivo: 'Editado' }],
        quitar: [{ rut: z, version: ez.version }],
      });

      expect(res.status).toBe(200);
      const cuerpo = res.body as GuardarExcepcionesRespuesta;
      expect(cuerpo.items.map((i) => i.rut)).toEqual([x, y]);
      expect(cuerpo.quitados).toEqual([z]);
      expect(await contar('lote_cambio')).toBe(lotesAntes + 1);
      const acciones = await spanner.consultar<{ accion: string }>(
        'SELECT accion FROM mantenedor_config.auditoria WHERE lote_id = @id ORDER BY accion',
        { id: cuerpo.loteId },
      );
      expect(acciones.map((f) => f.accion)).toEqual(['crear', 'editar', 'eliminar']);
    });

    it('dos usuarios agregando RUT distintos no generan conflicto', async () => {
      const [a, b] = [nuevoRut(), nuevoRut()];
      const [r1, r2] = await Promise.all([
        guardar(PEDRO, { agregar: [{ rut: a, tipo: 'SIEMPRE', motivo: 'De Pedro' }] }),
        guardar(ANA, { agregar: [{ rut: b, tipo: 'NUNCA', motivo: 'De Ana' }] }),
      ]);
      expect([r1.status, r2.status]).toEqual([200, 200]);
      const filas = await spanner.consultar<{ rut: string; creado_por: string }>(
        'SELECT rut, creado_por FROM mantenedor_config.excepcion_rut WHERE rut IN UNNEST(@ruts) ORDER BY creado_por',
        { ruts: [a, b] },
      );
      expect(filas.map((f) => f.creado_por).sort()).toEqual([ANA, PEDRO]);
    });

    it('el MISMO RUT agregado a la vez: uno gana (200) y el otro recibe 409 sin RUT', async () => {
      const rut = nuevoRut();
      const [r1, r2] = await Promise.all([
        guardar(PEDRO, { agregar: [{ rut, tipo: 'SIEMPRE', motivo: 'De Pedro' }] }),
        guardar(ANA, { agregar: [{ rut, tipo: 'NUNCA', motivo: 'De Ana' }] }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      const perdedor = r1.status === 409 ? r1 : r2;
      expect(JSON.stringify(perdedor.body)).not.toContain(rut);
      expect(
        await spanner.consultar('SELECT rut FROM mantenedor_config.excepcion_rut WHERE rut = @rut', { rut }),
      ).toHaveLength(1);
    });

    it('409 al agregar un RUT que ya existe: no escribe nada (tampoco los demás del lote) y no repite el RUT', async () => {
      const existente = nuevoRut();
      const creada = await agregarUno(existente, { motivo: 'Ya estaba' });
      const antes = await instantanea();

      const res = await guardar(ANA, {
        agregar: [
          { rut: nuevoRut(), tipo: 'NUNCA', motivo: 'Este iba bien' },
          { rut: existente, tipo: 'NUNCA', motivo: 'Repetido' },
        ],
      });

      expect(res.status).toBe(409);
      const cuerpo = res.body as ConflictoExcepcionesRespuesta;
      expect(cuerpo.code).toBe('CONFLICTO');
      expect(cuerpo.conflictos).toEqual([
        {
          operacion: 'agregar',
          indice: 1,
          servidor: {
            tipo: 'SIEMPRE',
            motivo: 'Ya estaba',
            vigenteHasta: null,
            estado: 'vigente',
            version: creada.version,
            creadoPor: PEDRO,
            creadoNombre: 'Pedro Soto',
            creadoEn: creada.creadoEn,
            actualizadoPor: PEDRO,
            actualizadoEn: creada.actualizadoEn,
          },
        },
      ]);
      expect(JSON.stringify(res.body)).not.toContain(existente);
      expect(await instantanea()).toBe(antes);
    });

    it('409 por versión al editar y al quitar (el servidor trae la versión actual); no escribe nada', async () => {
      const [a, b] = [nuevoRut(), nuevoRut()];
      const ea = await agregarUno(a);
      const eb = await agregarUno(b);
      // Ana cambia `a` y `b` mientras Pedro tenía la versión vieja.
      const ana = await guardar(ANA, {
        editar: [
          { rut: a, version: ea.version, tipo: 'NUNCA', motivo: 'De Ana' },
          { rut: b, version: eb.version, tipo: 'NUNCA', motivo: 'De Ana' },
        ],
      });
      expect(ana.status).toBe(200);
      const antes = await instantanea();

      const res = await guardar(PEDRO, {
        editar: [{ rut: a, version: ea.version, tipo: 'SIEMPRE', motivo: 'De Pedro' }],
        quitar: [{ rut: b, version: eb.version }],
      });

      expect(res.status).toBe(409);
      const cuerpo = res.body as ConflictoExcepcionesRespuesta;
      expect(cuerpo.conflictos.map((c) => [c.operacion, c.indice, c.servidor?.version, c.servidor?.motivo])).toEqual([
        ['editar', 0, 2, 'De Ana'],
        ['quitar', 0, 2, 'De Ana'],
      ]);
      expect(JSON.stringify(res.body)).not.toContain(a);
      expect(JSON.stringify(res.body)).not.toContain(b);
      expect(await instantanea()).toBe(antes);
    });

    it('409 con servidor null si el RUT ya no existe (otro lo quitó)', async () => {
      const rut = nuevoRut();
      const creada = await agregarUno(rut);
      expect((await guardar(ANA, { quitar: [{ rut, version: creada.version }] })).status).toBe(200);

      const res = await guardar(PEDRO, { editar: [{ rut, version: creada.version, tipo: 'NUNCA', motivo: 'Tarde' }] });

      expect(res.status).toBe(409);
      expect((res.body as ConflictoExcepcionesRespuesta).conflictos).toEqual([
        { operacion: 'editar', indice: 0, servidor: null },
      ]);
    });

    it('423 dentro del horario de bloqueo (sin escribir nada y sin RUT) y 200 fuera de él', async () => {
      const rut = nuevoRut();
      const antes = await instantanea();

      ahora = DENTRO_DE_VENTANA;
      const bloqueado = await guardar(PEDRO, { agregar: [{ rut, tipo: 'SIEMPRE', motivo: 'De noche' }] });
      expect(bloqueado.status).toBe(423);
      expect(bloqueado.body).toMatchObject({
        code: 'EDICION_BLOQUEADA',
        desde: 23,
        hasta: 4,
        hastaIso: '2026-11-11T04:00:00-03:00',
      });
      expect(JSON.stringify(bloqueado.body)).not.toContain(rut);
      expect(await instantanea()).toBe(antes);

      ahora = FUERA_DE_VENTANA;
      expect((await guardar(PEDRO, { agregar: [{ rut, tipo: 'SIEMPRE', motivo: 'De día' }] })).status).toBe(200);
    });

    it('403 para el Lector: no escribe nada', async () => {
      const antes = await instantanea();
      const res = await guardar(CARLA, { agregar: [{ rut: nuevoRut(), tipo: 'SIEMPRE', motivo: 'x' }] });
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ code: 'SIN_PERMISO' });
      expect(await instantanea()).toBe(antes);
    });

    it('401 sin token', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/excepciones/cambios').send({});
      expect(res.status).toBe(401);
    });

    it('400 con un RUT de dígito verificador incorrecto: sin eco del RUT, en agregar, editar y quitar', async () => {
      const malo = '12345678-4'; // el correcto es 12345678-5
      const antes = await instantanea();
      const casos = [
        { agregar: [{ rut: malo, tipo: 'SIEMPRE', motivo: 'x' }] },
        { editar: [{ rut: malo, version: 1, tipo: 'SIEMPRE', motivo: 'x' }] },
        { quitar: [{ rut: malo, version: 1 }] },
      ];
      for (const cuerpo of casos) {
        const res = await guardar(PEDRO, cuerpo);
        expect(res.status).toBe(400);
        const validacion = res.body as ValidacionRespuesta;
        expect(validacion.code).toBe('VALIDACION');
        expect(validacion.errores.map((e) => e.mensaje)).toEqual(['RUT inválido']);
        expect(JSON.stringify(res.body)).not.toContain('12345678');
      }
      expect(await instantanea()).toBe(antes);
    });

    it('400 con RUT mal formado, motivo vacío, lote vacío o fecha mal escrita (sin eco de lo enviado)', async () => {
      for (const cuerpo of [
        { agregar: [{ rut: '12.345.678-5', tipo: 'SIEMPRE', motivo: 'x' }] },
        { agregar: [{ rut: nuevoRut(), tipo: 'SIEMPRE', motivo: '   ' }] },
        { agregar: [{ rut: nuevoRut(), tipo: 'TALVEZ', motivo: 'x' }] },
        { agregar: [{ rut: nuevoRut(), tipo: 'SIEMPRE', motivo: 'x', vigenteHasta: '31-12-2026' }] },
        {},
      ]) {
        const res = await guardar(PEDRO, cuerpo);
        expect(res.status).toBe(400);
        expect(JSON.stringify(res.body)).not.toContain('12.345.678-5');
      }
    });

    it('400 con un RUT repetido en el lote, sin nombrar el RUT', async () => {
      const rut = nuevoRut();
      const res = await guardar(PEDRO, {
        agregar: [
          { rut, tipo: 'SIEMPRE', motivo: 'a' },
          { rut, tipo: 'NUNCA', motivo: 'b' },
        ],
      });
      expect(res.status).toBe(400);
      expect((res.body as ValidacionRespuesta).errores).toEqual([
        { ruta: 'agregar.1.rut', mensaje: 'El RUT viene repetido en el lote' },
      ]);
      expect(JSON.stringify(res.body)).not.toContain(rut);
    });

    it('400 si la vigencia es anterior a hoy; al editar se puede conservar una fecha ya vencida', async () => {
      const rut = nuevoRut();
      const malo = await guardar(PEDRO, {
        agregar: [{ rut, tipo: 'SIEMPRE', motivo: 'x', vigenteHasta: '2026-11-09' }],
      });
      expect(malo.status).toBe(400);
      expect((malo.body as ValidacionRespuesta).errores[0]?.ruta).toBe('agregar.0.vigenteHasta');
      expect(JSON.stringify(malo.body)).not.toContain(rut);

      // Hoy mismo es válido; al día siguiente ya está vencida y se puede editar el motivo sin cambiar la fecha.
      const creada = await agregarUno(rut, { vigenteHasta: '2026-11-10' });
      ahora = MANANA;
      const mismaFecha = await guardar(PEDRO, {
        editar: [
          { rut, version: creada.version, tipo: 'SIEMPRE', motivo: 'Solo el motivo', vigenteHasta: '2026-11-10' },
        ],
      });
      expect(mismaFecha.status).toBe(200);
      const otraFechaVencida = await guardar(PEDRO, {
        editar: [{ rut, version: 2, tipo: 'SIEMPRE', motivo: 'x', vigenteHasta: '2026-11-09' }],
      });
      expect(otraFechaVencida.status).toBe(400);
    });

    it('un error inesperado hace rollback de todo y no deja el RUT ni su mensaje en la respuesta ni en los logs', async () => {
      const rut = nuevoRut();
      const antes = await instantanea();
      vi.spyOn(ExcepcionesRepository.prototype, 'insertar').mockRejectedValueOnce(
        new Error(`Row [${rut}] already exists`),
      );

      let res: request.Response | undefined;
      const salida = await capturarSalida(async () => {
        res = await guardar(PEDRO, {
          agregar: [
            { rut: nuevoRut(), tipo: 'SIEMPRE', motivo: 'Este no debe quedar' },
            { rut, tipo: 'SIEMPRE', motivo: 'Este falla' },
          ],
        });
      });

      expect(res?.status).toBe(500);
      expect(JSON.stringify(res?.body)).not.toContain(rut);
      expect(salida).toContain('Error no controlado'); // la captura sí ve los logs de la API
      expect(salida).not.toContain(rut);
      expect(await instantanea()).toBe(antes);
    });

    it('los errores 400, 409 y 423 no dejan ningún RUT en los logs', async () => {
      const rut = nuevoRut();
      const creada = await agregarUno(rut);
      const salida = await capturarSalida(async () => {
        await guardar(PEDRO, { agregar: [{ rut, tipo: 'SIEMPRE', motivo: 'x' }] }); // 409
        await guardar(PEDRO, { agregar: [{ rut: '12345678-4', tipo: 'SIEMPRE', motivo: 'x' }] }); // 400
        ahora = DENTRO_DE_VENTANA;
        await guardar(PEDRO, { quitar: [{ rut, version: creada.version }] }); // 423
        ahora = FUERA_DE_VENTANA;
        await listar(PEDRO, `?q=${rut}`);
      });
      expect(salida).not.toContain(rut);
      expect(salida).not.toContain('12345678');
    });
  });

  describe('GET /excepciones', () => {
    it('todos los roles leen la lista, la más reciente primero, con el estado vigente/vencida de hoy', async () => {
      const [vigente, vence, sinFecha] = [nuevoRut(), nuevoRut(), nuevoRut()];
      await agregarUno(vigente, { motivo: 'Lista-estado vigente', vigenteHasta: '2026-12-31' });
      await agregarUno(vence, { motivo: 'Lista-estado vence', vigenteHasta: '2026-11-10' });
      await agregarUno(sinFecha, { motivo: 'Lista-estado sin fecha', tipo: 'NUNCA' });

      for (const correo of [CARLA, PEDRO, LUIS]) {
        const res = await listar(correo, '?q=Lista-estado');
        expect(res.status).toBe(200);
        const cuerpo = res.body as ExcepcionesRespuesta;
        expect(cuerpo).toMatchObject({ total: 3, pagina: 1, tamano: 25 });
        expect(cuerpo.items.map((i) => [i.rut, i.estado])).toEqual([
          [sinFecha, 'vigente'],
          [vence, 'vigente'], // vence hoy: vigente hasta el último día inclusive
          [vigente, 'vigente'],
        ]);
      }

      ahora = MANANA;
      const manana = (await listar(CARLA, '?q=Lista-estado')).body as ExcepcionesRespuesta;
      expect(manana.items.map((i) => i.estado)).toEqual(['vigente', 'vencida', 'vigente']);
      expect(manana.items[1]).toMatchObject({ rut: vence, vigenteHasta: '2026-11-10' });
    });

    it('filtra por tipo y busca por RUT (con o sin puntos y guion), motivo y analista', async () => {
      const [a, b] = [rutDe(14_141_414), rutDe(15_151_515)];
      await agregarUno(a, { tipo: 'SIEMPRE', motivo: 'Búsqueda alfa' });
      await agregarUno(b, { tipo: 'NUNCA', motivo: 'Búsqueda beta' }, ANA);

      const ruts = async (consulta: string) =>
        ((await listar(CARLA, consulta)).body as ExcepcionesRespuesta).items.map((i) => i.rut);

      expect(await ruts('?q=B%C3%BAsqueda&tipo=NUNCA')).toEqual([b]);
      expect(await ruts('?q=b%C3%9Asqueda%20ALFA')).toEqual([a]); // sin distinguir mayúsculas
      expect(await ruts(`?q=${encodeURIComponent('14.141.414')}`)).toEqual([a]);
      expect(await ruts(`?q=${a.split('-')[0]}`)).toEqual([a]);
      expect(await ruts(`?q=${encodeURIComponent(a)}`)).toEqual([a]);
      expect(await ruts('?q=ana%20rojas&tipo=NUNCA')).toContain(b);
      expect(await ruts('?q=sin%20coincidencias%20zzz')).toEqual([]);
      // `%` y `_` se buscan como texto, no como comodines.
      expect(await ruts('?q=%25')).toEqual([]);
    });

    it('pagina: total del filtro, páginas y tamaño', async () => {
      for (let i = 0; i < 5; i++) await agregarUno(nuevoRut(), { motivo: 'Paginación x' });
      const p1 = (await listar(CARLA, '?q=Paginaci%C3%B3n%20x&pagina=1&tamano=2')).body as ExcepcionesRespuesta;
      const p3 = (await listar(CARLA, '?q=Paginaci%C3%B3n%20x&pagina=3&tamano=2')).body as ExcepcionesRespuesta;
      const p4 = (await listar(CARLA, '?q=Paginaci%C3%B3n%20x&pagina=4&tamano=2')).body as ExcepcionesRespuesta;
      expect([p1.total, p1.items.length, p3.items.length, p4.items.length]).toEqual([5, 2, 1, 0]);
      expect(new Set([...p1.items].map((i) => i.rut)).size).toBe(2);
    });

    it('400 con parámetros inválidos y 401 sin token', async () => {
      expect((await listar(CARLA, '?tipo=TALVEZ')).status).toBe(400);
      expect((await listar(CARLA, '?tamano=1000')).status).toBe(400);
      expect((await request(app.getHttpServer()).get('/api/v1/excepciones')).status).toBe(401);
    });
  });
});

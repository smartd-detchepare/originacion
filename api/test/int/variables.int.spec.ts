import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  ActividadRespuesta,
  ConflictoVariableRespuesta,
  ValidacionRespuesta,
  Variable,
  VariableEliminadaRespuesta,
  VariableEscrituraRespuesta,
  VariablesRespuesta,
} from '@originacion/contracts';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { AuditoriaRepository } from '../../src/auditoria/auditoria.repository.js';
import { firmarToken } from '../../src/auth/token.testing.js';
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
const MARTA = 'marta.admin@demo.local'; // segunda Admin (token firmado en la prueba)

type Fila = Record<string, unknown>;

describe('Catálogo de variables contra Spanner (emulador, base temporal)', () => {
  aislarOutbox();
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;
  const tokens = new Map<string, string>();
  let contador = 0;
  /** Código que nadie usó todavía en esta suite. */
  const nuevoCodigo = (): string => `VAR_PRUEBA_${contador++}`;

  const token = async (correo: string): Promise<string> => {
    let t = tokens.get(correo);
    if (t === undefined) {
      if (correo === MARTA) {
        t = await firmarToken({
          sub: MARTA,
          preferred_username: MARTA,
          name: 'Marta Admin',
          roles: ['Admin'],
        });
      } else {
        const res = await request(app.getHttpServer()).post('/api/v1/dev/token').send({ correo });
        t = (res.body as { token: string }).token;
      }
      tokens.set(correo, t);
    }
    return t;
  };
  const pedir = async (correo: string, metodo: 'get' | 'post' | 'patch' | 'delete', ruta: string, cuerpo?: object) => {
    const servidor = request(app.getHttpServer());
    const r = servidor[metodo](`/api/v1/variables${ruta}`).set('Authorization', `Bearer ${await token(correo)}`);
    return cuerpo === undefined ? r : r.send(cuerpo);
  };
  const cuerpoCrear = (extra: Record<string, unknown> = {}) => ({
    codigo: nuevoCodigo(),
    nombre: 'Variable de prueba',
    diccionario: 'ESTRATEGIA',
    tipo: 'literal',
    descripcion: 'Una descripción',
    ...extra,
  });
  const crear = async (extra: Record<string, unknown> = {}, correo = LUIS): Promise<Variable> => {
    const res = await pedir(correo, 'post', '', cuerpoCrear(extra));
    expect(res.status).toBe(201);
    return (res.body as VariableEscrituraRespuesta).variable;
  };

  const leerFila = async (id: string): Promise<Fila | undefined> =>
    (await spanner.consultar<Fila>(`SELECT * FROM variable WHERE id = @id`, { id }))[0];
  const auditoriaDe = (id: string): Promise<Fila[]> =>
    spanner.consultar<Fila>(`SELECT * FROM auditoria WHERE entidad_id = @id ORDER BY commit_ts, id`, { id });
  const contar = async (tabla: string): Promise<number> =>
    Number((await spanner.consultar<{ n: number }>(`SELECT COUNT(*) AS n FROM ${tabla}`))[0]?.n);
  const instantanea = async (): Promise<string> => {
    const resultado: Record<string, Fila[]> = {};
    for (const t of ['variable', 'auditoria', 'lote_cambio', 'config_estado']) {
      resultado[t] = await spanner.consultar(`SELECT * FROM ${t} ORDER BY 1`);
    }
    return JSON.stringify(resultado);
  };

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    spanner = app.get(SpannerService);
    // El verificador local revalida en la tabla `usuario`: la segunda Admin debe estar registrada.
    await spanner.runInTransaction((tx) =>
      tx.ejecutar(
        `INSERT INTO usuario (id, correo, nombre, rol, activo, version, creado_en, actualizado_en, actualizado_por)
         VALUES (@id, @correo, 'Marta Admin', 'Admin', true, 1, PENDING_COMMIT_TIMESTAMP(), PENDING_COMMIT_TIMESTAMP(), 'prueba')`,
        { id: randomUUID(), correo: MARTA },
      ),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
    await base?.borrar();
  });

  describe('permisos', () => {
    it('Editor y Lector reciben 403 en cada verbo y no se escribe nada', async () => {
      const ficha = await crear();
      const antes = await instantanea();
      for (const correo of [PEDRO, CARLA]) {
        const respuestas = [
          await pedir(correo, 'get', ''),
          await pedir(correo, 'post', '', cuerpoCrear()),
          await pedir(correo, 'patch', `/${ficha.id}`, { version: ficha.version, nombre: 'Otro' }),
          await pedir(correo, 'delete', `/${ficha.id}?version=${ficha.version}`),
        ];
        for (const res of respuestas) {
          expect(res.status).toBe(403);
          expect((res.body as { code: string }).code).toBe('SIN_PERMISO');
        }
      }
      expect(await instantanea()).toBe(antes);
    });

    it('sin sesión responde 401', async () => {
      await request(app.getHttpServer()).get('/api/v1/variables').expect(401);
    });
  });

  describe('seed', () => {
    it('carga las 125 definiciones existentes como fichas activas con versión 1, sin auditoría', async () => {
      const res = await pedir(LUIS, 'get', '');
      expect(res.status).toBe(200);
      const cuerpo = res.body as VariablesRespuesta;
      const sembradas = cuerpo.items.filter((v) => !v.codigo.startsWith('VAR_PRUEBA_'));
      expect(sembradas).toHaveLength(125);
      expect(sembradas.every((v) => v.activa && v.version === 1 && v.actualizadoPor === 'carga-inicial')).toBe(true);
      expect(await auditoriaDe('n_BCO_DEU_CON_CUO')).toHaveLength(0);
      const cuo = cuerpo.items.find((v) => v.codigo === 'BCO_DEU_CON_CUO');
      expect(cuo).toMatchObject({ diccionario: 'BANCO', tipo: 'rango', descripcion: 'Recálculo Oferta' });
    });
  });

  describe('Admin: crear, editar, desactivar y eliminar', () => {
    it('crea una ficha con versión 1, autor y una fila de auditoría en un lote', async () => {
      const lotesAntes = await contar('lote_cambio');
      const configAntes = await spanner.consultar<Fila>(`SELECT version FROM config_estado`);
      const codigo = nuevoCodigo();
      const res = await pedir(LUIS, 'post', '', cuerpoCrear({ codigo, nombre: '  Con espacios  ' }));
      expect(res.status).toBe(201);
      const { variable, loteId } = res.body as VariableEscrituraRespuesta;
      expect(variable).toMatchObject({
        codigo,
        nombre: 'Con espacios',
        diccionario: 'ESTRATEGIA',
        tipo: 'literal',
        activa: true,
        version: 1,
        actualizadoPor: LUIS,
      });

      expect(await contar('lote_cambio')).toBe(lotesAntes + 1);
      const [lote] = await spanner.consultar<Fila>(`SELECT * FROM lote_cambio WHERE id = @loteId`, { loteId });
      expect(lote).toMatchObject({ usuario: LUIS, rol: 'Admin', cantidad: 1 });
      expect(lote?.['notificado_en']).toBeNull(); // sin tarjeta de Teams
      const auditoria = await auditoriaDe(variable.id);
      expect(auditoria).toHaveLength(1);
      expect(auditoria[0]).toMatchObject({
        lote_id: loteId,
        entidad: 'variable',
        seccion: 'variables',
        accion: 'crear',
        antes: null,
        usuario: LUIS,
        rol: 'Admin',
      });
      expect(auditoria[0]?.['despues']).toMatchObject({ codigo, nombre: 'Con espacios', activa: true });
      expect(Number(auditoria[0]?.['version'])).toBe(1);
      // La versión global de la configuración no cambia.
      expect(await spanner.consultar<Fila>(`SELECT version FROM config_estado`)).toEqual(configAntes);
    });

    it('sin bloqueo horario: escribe aunque sea de noche', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-11T02:30:00.000Z') }); // 23:30 en Santiago
      try {
        const res = await pedir(LUIS, 'post', '', cuerpoCrear());
        expect(res.status).toBe(201);
      } finally {
        vi.useRealTimers();
      }
    });

    it('edita campos: sube la versión y la auditoría lleva antes y después', async () => {
      const ficha = await crear();
      const res = await pedir(LUIS, 'patch', `/${ficha.id}`, {
        version: 1,
        nombre: 'Nombre nuevo',
        diccionario: 'CMF',
        tipo: 'rango',
        descripcion: '',
      });
      expect(res.status).toBe(200);
      const { variable, loteId } = res.body as VariableEscrituraRespuesta;
      expect(variable).toMatchObject({
        id: ficha.id,
        codigo: ficha.codigo,
        nombre: 'Nombre nuevo',
        diccionario: 'CMF',
        tipo: 'rango',
        descripcion: '',
        version: 2,
      });
      const auditoria = await auditoriaDe(ficha.id);
      expect(auditoria.map((a) => a['accion'])).toEqual(['crear', 'editar']);
      expect(auditoria[1]).toMatchObject({ lote_id: loteId, seccion: 'variables', entidad: 'variable' });
      expect(Number(auditoria[1]?.['version'])).toBe(2);
      expect(auditoria[1]?.['antes']).toMatchObject({ nombre: 'Variable de prueba', diccionario: 'ESTRATEGIA' });
      expect(auditoria[1]?.['despues']).toMatchObject({ nombre: 'Nombre nuevo', diccionario: 'CMF', tipo: 'rango' });
    });

    it('desactiva y reactiva: acciones desactivar y activar; la ficha inactiva sigue en el listado', async () => {
      const ficha = await crear();
      const off = await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, activa: false });
      expect(off.status).toBe(200);
      expect((off.body as VariableEscrituraRespuesta).variable).toMatchObject({ activa: false, version: 2 });
      const on = await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 2, activa: true });
      expect((on.body as VariableEscrituraRespuesta).variable).toMatchObject({ activa: true, version: 3 });
      expect((await auditoriaDe(ficha.id)).map((a) => a['accion'])).toEqual(['crear', 'desactivar', 'activar']);

      await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 3, activa: false });
      const lista = (await pedir(LUIS, 'get', `?q=${ficha.codigo}`)).body as VariablesRespuesta;
      expect(lista.items).toHaveLength(1);
      expect(lista.items[0]).toMatchObject({ id: ficha.id, activa: false });
    });

    it('elimina de forma lógica: la fila queda con eliminado_en, no sale en el listado y se audita', async () => {
      const ficha = await crear();
      const res = await pedir(LUIS, 'delete', `/${ficha.id}?version=1`);
      expect(res.status).toBe(200);
      const cuerpo = res.body as VariableEliminadaRespuesta;
      expect(cuerpo.id).toBe(ficha.id);

      const fila = await leerFila(ficha.id);
      expect(fila?.['eliminado_en']).not.toBeNull();
      expect(Number(fila?.['version'])).toBe(2);
      const lista = (await pedir(LUIS, 'get', `?q=${ficha.codigo}`)).body as VariablesRespuesta;
      expect(lista.items).toHaveLength(0);
      const todas = (await pedir(LUIS, 'get', '')).body as VariablesRespuesta;
      expect(todas.items.some((v) => v.id === ficha.id)).toBe(false);

      const auditoria = await auditoriaDe(ficha.id);
      expect(auditoria[1]).toMatchObject({
        lote_id: cuerpo.loteId,
        accion: 'eliminar',
        seccion: 'variables',
        despues: null,
      });
      expect(auditoria[1]?.['antes']).toMatchObject({ codigo: ficha.codigo });
      expect(Number(auditoria[1]?.['version'])).toBe(2);
    });

    it('el código de una ficha eliminada queda libre para una nueva', async () => {
      const ficha = await crear();
      await pedir(LUIS, 'delete', `/${ficha.id}?version=1`).then((r) => expect(r.status).toBe(200));
      const nueva = await crear({ codigo: ficha.codigo });
      expect(nueva.id).not.toBe(ficha.id);
      expect(nueva.codigo).toBe(ficha.codigo);
    });
  });

  describe('base de datos', () => {
    it('el índice único impide dos fichas vigentes con el mismo código, aunque se salte la API', async () => {
      const ficha = await crear();
      const insertar = (id: string) =>
        spanner.database.runTransactionAsync(async (tx) => {
          await tx.runUpdate({
            sql: `INSERT INTO variable (id, codigo, nombre, diccionario, tipo, descripcion, activa, version, creado_en, actualizado_en, actualizado_por)
                  VALUES (@id, @codigo, 'x', 'CMF', 'literal', '', true, 1, PENDING_COMMIT_TIMESTAMP(), PENDING_COMMIT_TIMESTAMP(), 'prueba')`,
            params: { id, codigo: ficha.codigo },
          });
          await tx.commit();
        });
      await expect(insertar('duplicada-1')).rejects.toThrow(/already exists|ALREADY_EXISTS/i);
      await pedir(LUIS, 'delete', `/${ficha.id}?version=1`);
      await insertar('duplicada-2'); // con la ficha eliminada, el código vuelve a estar libre
    });
  });

  describe('listado', () => {
    it('filtra por diccionario y por texto (código, nombre, descripción) sin distinguir mayúsculas', async () => {
      const a = await crear({ nombre: 'Zeta Especial Uno', diccionario: 'RENTA' });
      await crear({ nombre: 'Otro', descripcion: 'contiene ZETA ESPECIAL', diccionario: 'BANCO' });
      const porTexto = (await pedir(LUIS, 'get', '?q=zeta%20especial')).body as VariablesRespuesta;
      expect(porTexto.total).toBe(2);
      const combinado = (await pedir(LUIS, 'get', '?q=zeta%20especial&diccionario=RENTA')).body as VariablesRespuesta;
      expect(combinado.items.map((v) => v.id)).toEqual([a.id]);
      const porCodigo = (await pedir(LUIS, 'get', `?q=${a.codigo.toLowerCase()}`)).body as VariablesRespuesta;
      expect(porCodigo.items.map((v) => v.id)).toEqual([a.id]);
      const sembradas = (await pedir(LUIS, 'get', '?diccionario=CMF')).body as VariablesRespuesta;
      expect(sembradas.items.filter((v) => !v.codigo.startsWith('VAR_PRUEBA_'))).toHaveLength(13);
      expect([...sembradas.items.map((v) => v.codigo)]).toEqual([...sembradas.items.map((v) => v.codigo)].sort());
    });

    it('un diccionario desconocido da 400', async () => {
      const res = await pedir(LUIS, 'get', '?diccionario=OTRO');
      expect(res.status).toBe(400);
      expect((res.body as ValidacionRespuesta).code).toBe('VALIDACION');
    });
  });

  describe('código duplicado y validación → 400', () => {
    it('crear con un código ya usado (aun con otras mayúsculas) da 400 claro y no escribe nada', async () => {
      const ficha = await crear();
      const antes = await instantanea();
      for (const codigo of [ficha.codigo, ficha.codigo.toLowerCase()]) {
        const res = await pedir(LUIS, 'post', '', cuerpoCrear({ codigo }));
        expect(res.status).toBe(400);
        const cuerpo = res.body as ValidacionRespuesta;
        expect(cuerpo.code).toBe('VALIDACION');
        expect(cuerpo.errores).toEqual([{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }]);
      }
      expect(await instantanea()).toBe(antes);
    });

    it('editar el código a uno ya usado da 400; conservar el propio código no cuenta como duplicado', async () => {
      const a = await crear();
      const b = await crear();
      const antes = await instantanea();
      const duplicado = await pedir(LUIS, 'patch', `/${b.id}`, { version: 1, codigo: a.codigo });
      expect(duplicado.status).toBe(400);
      expect((duplicado.body as ValidacionRespuesta).errores[0]?.ruta).toBe('codigo');
      expect(await instantanea()).toBe(antes);

      const propio = await pedir(LUIS, 'patch', `/${b.id}`, { version: 1, codigo: b.codigo, nombre: 'Mismo código' });
      expect(propio.status).toBe(200);
    });

    it('campos inválidos y PATCH sin cambios dan 400 sin escribir', async () => {
      const ficha = await crear();
      const antes = await instantanea();
      const malos = [
        await pedir(LUIS, 'post', '', cuerpoCrear({ codigo: 'con espacio' })),
        await pedir(LUIS, 'post', '', cuerpoCrear({ diccionario: 'OTRO' })),
        await pedir(LUIS, 'post', '', cuerpoCrear({ tipo: 'window' })),
        await pedir(LUIS, 'post', '', cuerpoCrear({ nombre: '   ' })),
        await pedir(LUIS, 'patch', `/${ficha.id}`, { nombre: 'Sin versión' }),
        await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1 }),
        await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, nombre: ficha.nombre }), // mismo valor: sin cambios
        await pedir(LUIS, 'delete', `/${ficha.id}`), // falta ?version
      ];
      for (const res of malos) {
        expect(res.status).toBe(400);
        expect((res.body as ValidacionRespuesta).code).toBe('VALIDACION');
      }
      expect(await instantanea()).toBe(antes);
    });
  });

  describe('versión por ficha → 409 sin escrituras parciales', () => {
    it('dos Admin editan la misma ficha: gana el primero y el segundo recibe 409 con el estado del servidor', async () => {
      const ficha = await crear();
      const primero = await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, nombre: 'Cambio de Luis' });
      expect(primero.status).toBe(200);
      const antes = await instantanea();

      const segundo = await pedir(MARTA, 'patch', `/${ficha.id}`, {
        version: 1,
        nombre: 'Cambio de Marta',
        descripcion: 'No debe quedar',
      });
      expect(segundo.status).toBe(409);
      const cuerpo = segundo.body as ConflictoVariableRespuesta;
      expect(cuerpo.code).toBe('CONFLICTO');
      expect(cuerpo.servidor).toMatchObject({
        id: ficha.id,
        nombre: 'Cambio de Luis',
        version: 2,
        actualizadoPor: LUIS,
      });
      expect(await instantanea()).toBe(antes); // ni ficha, ni lote, ni auditoría, ni versión global
      expect((await leerFila(ficha.id))?.['nombre']).toBe('Cambio de Luis');
    });

    it('dos Admin a la vez con la misma versión: exactamente uno gana y el otro recibe 409', async () => {
      const ficha = await crear();
      const [a, b] = await Promise.all([
        pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, nombre: 'Luis' }),
        pedir(MARTA, 'patch', `/${ficha.id}`, { version: 1, nombre: 'Marta' }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const fila = await leerFila(ficha.id);
      expect(Number(fila?.['version'])).toBe(2);
      expect((await auditoriaDe(ficha.id)).map((x) => x['accion'])).toEqual(['crear', 'editar']);
    });

    it('desactivar y eliminar con una versión vieja también dan 409 y no cambian nada', async () => {
      const ficha = await crear();
      await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, nombre: 'Nuevo' });
      const antes = await instantanea();
      const desactivar = await pedir(MARTA, 'patch', `/${ficha.id}`, { version: 1, activa: false });
      const eliminar = await pedir(MARTA, 'delete', `/${ficha.id}?version=1`);
      expect(desactivar.status).toBe(409);
      expect(eliminar.status).toBe(409);
      expect((eliminar.body as ConflictoVariableRespuesta).servidor).toMatchObject({ version: 2, nombre: 'Nuevo' });
      expect(await instantanea()).toBe(antes);
    });

    it('editar una ficha que otro Admin eliminó da 409 con servidor null; un id inexistente da 404', async () => {
      const ficha = await crear();
      await pedir(LUIS, 'delete', `/${ficha.id}?version=1`);
      const antes = await instantanea();
      const editar = await pedir(MARTA, 'patch', `/${ficha.id}`, { version: 1, nombre: 'Tarde' });
      const eliminar = await pedir(MARTA, 'delete', `/${ficha.id}?version=2`);
      for (const res of [editar, eliminar]) {
        expect(res.status).toBe(409);
        expect((res.body as ConflictoVariableRespuesta).servidor).toBeNull();
      }
      const inexistente = await pedir(LUIS, 'patch', '/no-existe', { version: 1, nombre: 'x' });
      expect(inexistente.status).toBe(404);
      expect((inexistente.body as { code: string }).code).toBe('NO_ENCONTRADO');
      expect(await instantanea()).toBe(antes);
    });
  });

  describe('auditoría y registro de actividad', () => {
    it('cada escritura aparece en GET /actividad con sección variables, nombre de la variable y acción', async () => {
      const ficha = await crear({ nombre: 'Variable para actividad' });
      await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, activa: false });
      await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 2, descripcion: 'Otra' });
      await pedir(LUIS, 'delete', `/${ficha.id}?version=3`);

      const res = await request(app.getHttpServer())
        .get('/api/v1/actividad?seccion=variables&q=variable%20para%20actividad&tamano=50')
        .set('Authorization', `Bearer ${await token(CARLA)}`);
      expect(res.status).toBe(200);
      const { items } = res.body as ActividadRespuesta;
      const mios = items.filter((e) => e.entidadId === ficha.id);
      expect(mios.map((e) => e.accion).sort()).toEqual(['crear', 'desactivar', 'editar', 'eliminar']);
      expect(mios.every((e) => e.seccion === 'variables' && e.tipo === 'cambio' && e.usuario === LUIS)).toBe(true);
      expect(mios.every((e) => e.nombre === 'Variable para actividad')).toBe(true);
      expect(mios.map((e) => e.detalle).sort()).toEqual([
        'Variable para actividad: Creada',
        'Variable para actividad: Desactivada',
        'Variable para actividad: Eliminada',
        'Variable para actividad: Valor modificado',
      ]);
    });
  });

  describe('transacción', () => {
    it('si falla la escritura de la auditoría se revierte todo: crear, editar y eliminar no dejan rastro', async () => {
      const ficha = await crear();
      const antes = await instantanea();
      vi.spyOn(AuditoriaRepository.prototype, 'insertarEntrada').mockRejectedValue(new Error('falla simulada'));

      const resultados = [
        await pedir(LUIS, 'post', '', cuerpoCrear()),
        await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, nombre: 'No debe quedar' }),
        await pedir(LUIS, 'delete', `/${ficha.id}?version=1`),
      ];
      for (const res of resultados) expect(res.status).toBe(500);
      vi.restoreAllMocks();
      expect(await instantanea()).toBe(antes);
    });

    it('si falla el UPDATE de la ficha no queda lote ni auditoría', async () => {
      const ficha = await crear();
      const antes = await instantanea();
      const { VariablesRepository } = await import('../../src/variables/variables.repository.js');
      vi.spyOn(VariablesRepository.prototype, 'actualizar').mockRejectedValueOnce(new Error('falla simulada'));
      const res = await pedir(LUIS, 'patch', `/${ficha.id}`, { version: 1, nombre: 'No debe quedar' });
      expect(res.status).toBe(500);
      expect(await instantanea()).toBe(antes);
    });
  });
});

import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { GuardarExcepcionesSchema, type GuardarExcepciones } from '@originacion/contracts';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../core/auth/auth.testing';
import { Reloj } from '../shared/reloj/reloj';
import { MIE_23_30 } from './configuracion.testing';
import { ErrorGuardarExcepciones, ExcepcionesApi } from './excepciones.api';
import { ExcepcionesStore } from './excepciones.store';
import {
  EX_A,
  EX_B,
  EX_C,
  LISTA_DEMO,
  RUT_NUEVO,
  RUT_NUEVO_2,
  modificada,
  respuestaGuardado,
  sinRut,
} from './excepciones.testing';

const MIE_10_00 = Date.parse('2026-07-15T14:00:00.000Z');

describe('ExcepcionesStore', () => {
  let store: ExcepcionesStore;
  let auth: AuthFake;
  const api = { listarTodas: vi.fn(), guardar: vi.fn() };
  const loteEnviado = (n = 0): GuardarExcepciones => api.guardar.mock.calls[n]?.[0];
  const datos = { tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: null } as const;
  const conflicto = (conflictos: unknown[]) =>
    new ErrorGuardarExcepciones(409, { code: 'CONFLICTO', conflictos } as never);

  beforeEach(async () => {
    api.listarTodas.mockReset().mockResolvedValue([...LISTA_DEMO]);
    api.guardar.mockReset();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ExcepcionesApi, useValue: api }],
    });
    auth = TestBed.inject(AuthFake);
    auth.fijarUsuario(USUARIO_EDITOR);
    TestBed.inject(Reloj).fijar(MIE_10_00);
    store = TestBed.inject(ExcepcionesStore);
    await store.cargar();
  });

  describe('cargar y filas', () => {
    it('muestra la lista guardada, la más reciente primero, sin cambios y con hoy en America/Santiago', () => {
      expect(store.cargada()).toBe(true);
      expect(store.hoy()).toBe('2026-07-15');
      expect(store.cantidad()).toBe(0);
      expect(store.filas().map((f) => [f.rut, f.st, f.vencida, f.porNombre])).toEqual([
        [EX_A.rut, null, false, 'Ana Rojas'],
        [EX_B.rut, null, false, 'Luis Pérez'],
        [EX_C.rut, null, true, 'Carla Muñoz'],
      ]);
    });

    it('la vigencia de hoy no está vencida: vence al terminar el día', () => {
      store.editar(EX_A.rut, { ...datos, vigenteHasta: '2026-07-15' });
      expect(store.filas().find((f) => f.rut === EX_A.rut)?.vencida).toBe(false);
      store.editar(EX_A.rut, { ...datos, vigenteHasta: '2026-07-14' });
      expect(store.filas().find((f) => f.rut === EX_A.rut)?.vencida).toBe(true);
    });
  });

  describe('agregar', () => {
    it('varios RUT a la vez: filas "nuevo" arriba, a nombre del usuario, y cuentan como un cambio cada una', () => {
      store.agregar([RUT_NUEVO, RUT_NUEVO_2], datos);
      expect(store.cantidad()).toBe(2);
      const nuevas = store.filas().filter((f) => f.st === 'nuevo');
      expect(nuevas.map((f) => f.rut)).toEqual([RUT_NUEVO, RUT_NUEVO_2]);
      expect(nuevas.every((f) => f.porNombre === 'Pedro Soto' && f.creadoEn === null)).toBe(true);
      expect(
        store
          .filas()
          .slice(0, 2)
          .map((f) => f.st),
      ).toEqual(['nuevo', 'nuevo']);
      expect(store.existentes().has(RUT_NUEVO)).toBe(true);
      expect(store.base()).toHaveLength(3); // lo guardado no cambia
    });

    it('un Lector no puede agregar, editar ni quitar', () => {
      auth.fijarUsuario(USUARIO_LECTOR);
      store.agregar([RUT_NUEVO], datos);
      store.editar(EX_A.rut, { ...datos, motivo: 'x' });
      store.quitar(EX_B.rut);
      expect(store.cantidad()).toBe(0);
    });
  });

  describe('bloqueo horario', () => {
    it('dentro del horario de bloqueo no se agrega, edita ni quita, y guardar responde sin-permiso sin llamar a la API', async () => {
      store.agregar([RUT_NUEVO], datos);
      TestBed.inject(Reloj).fijar(MIE_23_30);
      store.agregar([RUT_NUEVO_2], datos);
      store.editar(EX_A.rut, { ...datos, motivo: 'x' });
      store.quitar(EX_B.rut);
      expect(store.cantidad()).toBe(1); // solo el cambio previo al bloqueo
      expect(await store.guardar()).toEqual({ tipo: 'sin-permiso' });
      expect(await store.resolverConflictos([], {})).toEqual({ tipo: 'sin-permiso' });
      expect(api.guardar).not.toHaveBeenCalled();
      store.descartar(); // descartar sigue permitido
      expect(store.cantidad()).toBe(0);
    });
  });

  describe('quitar y deshacer', () => {
    it('un RUT guardado queda "quitado" y se puede deshacer', () => {
      store.quitar(EX_B.rut);
      expect(store.cantidad()).toBe(1);
      expect(store.filas().find((f) => f.rut === EX_B.rut)?.st).toBe('quitado');
      expect(store.existentes().has(EX_B.rut)).toBe(false); // se puede volver a agregar
      store.deshacer(EX_B.rut);
      expect(store.cantidad()).toBe(0);
      expect(store.filas().find((f) => f.rut === EX_B.rut)?.st).toBeNull();
    });

    it('descartar un RUT nuevo lo saca de la lista sin dejar cambio', () => {
      store.agregar([RUT_NUEVO], datos);
      store.quitar(RUT_NUEVO);
      expect(store.cantidad()).toBe(0);
      expect(store.filas().some((f) => f.rut === RUT_NUEVO)).toBe(false);
    });

    it('agregar de nuevo un RUT quitado con los mismos datos lo restaura; con otros, queda "editado"', () => {
      store.quitar(EX_B.rut);
      store.agregar([EX_B.rut], { tipo: EX_B.tipo, motivo: EX_B.motivo, vigenteHasta: EX_B.vigenteHasta });
      expect(store.cantidad()).toBe(0);
      store.quitar(EX_B.rut);
      store.agregar([EX_B.rut], { ...datos });
      expect(store.filas().find((f) => f.rut === EX_B.rut)).toMatchObject({ st: 'editado', tipo: 'SIEMPRE' });
    });
  });

  describe('editar', () => {
    it('marca la fila "editado" con los datos nuevos; volver a lo guardado deja de ser un cambio', () => {
      store.editar(EX_A.rut, { tipo: 'NUNCA', motivo: 'Cambió', vigenteHasta: null });
      expect(store.filas().find((f) => f.rut === EX_A.rut)).toMatchObject({
        st: 'editado',
        tipo: 'NUNCA',
        motivo: 'Cambió',
        vigenteHasta: null,
        porNombre: 'Ana Rojas',
      });
      expect(store.cantidad()).toBe(1);
      store.editar(EX_A.rut, { tipo: EX_A.tipo, motivo: EX_A.motivo, vigenteHasta: EX_A.vigenteHasta });
      expect(store.cantidad()).toBe(0);
    });

    it('editar un RUT nuevo cambia lo que se va a agregar', () => {
      store.agregar([RUT_NUEVO], datos);
      store.editar(RUT_NUEVO, { ...datos, motivo: 'Otro' });
      expect(store.cantidad()).toBe(1);
      expect(store.construirLote()?.agregar).toEqual([{ rut: RUT_NUEVO, ...datos, motivo: 'Otro' }]);
    });
  });

  describe('construirLote', () => {
    it('agregar, editar y quitar con la versión de cada RUT; cumple el contrato y respeta el comentario', () => {
      store.agregar([RUT_NUEVO], { ...datos, vigenteHasta: '2026-12-31' });
      store.editar(EX_A.rut, { tipo: 'NUNCA', motivo: 'Cambió', vigenteHasta: null });
      store.quitar(EX_B.rut);
      const lote = store.construirLote('  ajuste  ') as GuardarExcepciones;
      expect(lote).toEqual({
        comentario: 'ajuste',
        agregar: [{ rut: RUT_NUEVO, tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: '2026-12-31' }],
        editar: [{ rut: EX_A.rut, tipo: 'NUNCA', motivo: 'Cambió', vigenteHasta: null, version: 1 }],
        quitar: [{ rut: EX_B.rut, version: 1 }],
      });
      expect(GuardarExcepcionesSchema.safeParse(lote).success).toBe(true);
    });

    it('sin cambios no hay lote', () => {
      expect(store.construirLote()).toBeNull();
    });
  });

  describe('guardar', () => {
    it('200: los RUT guardados pasan a la lista con su versión, los quitados salen y no quedan cambios', async () => {
      store.agregar([RUT_NUEVO], datos);
      store.quitar(EX_B.rut);
      api.guardar.mockResolvedValue(
        respuestaGuardado(
          [
            {
              ...EX_A,
              rut: RUT_NUEVO,
              ...datos,
              estado: 'vigente',
              creadoPor: USUARIO_EDITOR.correo,
              creadoNombre: 'Pedro Soto',
              creadoEn: '2026-07-15T14:00:00.000Z',
              actualizadoEn: '2026-07-15T14:00:00.000Z',
            },
          ],
          [EX_B.rut],
        ),
      );

      const r = await store.guardar('listo');

      expect(r).toEqual({ tipo: 'ok', cantidad: 2 });
      expect(loteEnviado().comentario).toBe('listo');
      expect(store.cantidad()).toBe(0);
      expect(
        store
          .base()
          .map((e) => e.rut)
          .sort(),
      ).toEqual([RUT_NUEVO, EX_A.rut, EX_C.rut].sort());
      expect(store.filas()[0]).toMatchObject({ rut: RUT_NUEVO, st: null, porNombre: 'Pedro Soto' });
      expect(store.guardando()).toBe(false);
    });

    it('lo que se edita mientras se guarda sigue como cambio pendiente', async () => {
      store.quitar(EX_B.rut);
      api.guardar.mockImplementation(() => {
        store.editar(EX_A.rut, { ...datos, motivo: 'Mientras tanto' });
        return Promise.resolve(respuestaGuardado([], [EX_B.rut]));
      });
      await store.guardar();
      expect(store.cantidad()).toBe(1);
      expect(store.filas().find((f) => f.rut === EX_A.rut)?.st).toBe('editado');
    });

    it('sin cambios, Lector y guardado en curso no llaman a la API', async () => {
      expect(await store.guardar()).toEqual({ tipo: 'sin-cambios' });
      store.quitar(EX_B.rut);
      let terminar!: () => void;
      api.guardar.mockReturnValue(new Promise((r) => (terminar = () => r(respuestaGuardado([], [EX_B.rut])))));
      const primero = store.guardar();
      expect(store.guardando()).toBe(true);
      expect(await store.guardar()).toEqual({ tipo: 'ocupado' });
      terminar();
      await primero;
      expect(api.guardar).toHaveBeenCalledTimes(1);
      auth.fijarUsuario(USUARIO_LECTOR);
      expect(await store.guardar()).toEqual({ tipo: 'sin-permiso' });
    });

    it('423 → bloqueo, 403 → sin-permiso, 400 y red → error; el borrador queda intacto', async () => {
      store.agregar([RUT_NUEVO], datos);
      const intentar = async (error: unknown) => {
        api.guardar.mockRejectedValueOnce(error);
        return (await store.guardar()).tipo;
      };
      expect(
        await intentar(
          new ErrorGuardarExcepciones(423, {
            code: 'EDICION_BLOQUEADA',
            desde: 23,
            hasta: 4,
            hastaIso: '2026-07-16T04:00:00-04:00',
          }),
        ),
      ).toBe('bloqueo');
      expect(await intentar(new ErrorGuardarExcepciones(403, { code: 'SIN_PERMISO' }))).toBe('sin-permiso');
      expect(await intentar(new ErrorGuardarExcepciones(400, { code: 'VALIDACION', errores: [] }))).toBe('error');
      expect(await intentar(new Error('sin red'))).toBe('error');
      expect(store.cantidad()).toBe(1);
      expect(store.guardando()).toBe(false);
    });

    it('dos usuarios con RUT distintos no se pisan: el guardado del otro no entra en mi lote ni lo bloquea', async () => {
      // Otro analista agregó RUT_NUEVO_2 después de que yo cargué; yo solo toco RUT_NUEVO.
      store.agregar([RUT_NUEVO], datos);
      api.guardar.mockResolvedValue(
        respuestaGuardado([{ ...EX_A, rut: RUT_NUEVO, ...datos, creadoEn: '2026-07-15T14:00:00.000Z' }]),
      );
      expect((await store.guardar()).tipo).toBe('ok');
      expect(loteEnviado().editar).toEqual([]);
      expect(loteEnviado().quitar).toEqual([]);
      expect(loteEnviado().agregar.map((a) => a.rut)).toEqual([RUT_NUEVO]);
    });
  });

  describe('conflicto 409', () => {
    it('agregar un RUT que otro ya agregó: el servidor pasa a la lista y el RUT queda como edición mía', async () => {
      store.agregar([RUT_NUEVO], { ...datos, motivo: 'Mío' });
      const delOtro = { ...EX_B, rut: RUT_NUEVO, motivo: 'Del otro', tipo: 'NUNCA' as const };
      api.guardar.mockRejectedValueOnce(conflicto([{ operacion: 'agregar', indice: 0, servidor: sinRut(delOtro) }]));

      const r = await store.guardar();

      expect(r.tipo).toBe('conflicto');
      if (r.tipo !== 'conflicto') return;
      expect(r.conflictos).toEqual([
        { rut: RUT_NUEVO, operacion: 'agregar', mio: { ...datos, motivo: 'Mío' }, servidor: delOtro },
      ]);
      expect(store.filas().find((f) => f.rut === RUT_NUEVO)).toMatchObject({ st: 'editado', motivo: 'Mío' });
      expect(store.base().some((e) => e.rut === RUT_NUEVO)).toBe(true);
    });

    it('"usar el suyo" descarta mi cambio y no vuelve a enviar ese RUT (los demás cambios se guardan)', async () => {
      store.editar(EX_A.rut, { ...datos, motivo: 'Mío' });
      store.agregar([RUT_NUEVO], datos);
      const nueva = modificada(EX_A, 2, { motivo: 'Del otro' });
      api.guardar.mockRejectedValueOnce(conflicto([{ operacion: 'editar', indice: 0, servidor: sinRut(nueva) }]));
      const r = await store.guardar();
      if (r.tipo !== 'conflicto') throw new Error('se esperaba conflicto');
      expect(store.base().find((e) => e.rut === EX_A.rut)?.version).toBe(2);

      api.guardar.mockResolvedValueOnce(
        respuestaGuardado([{ ...EX_B, rut: RUT_NUEVO, creadoEn: '2026-07-15T14:00:00.000Z' }]),
      );
      const reintento = await store.resolverConflictos(r.conflictos, { [EX_A.rut]: 'suyo' });

      expect(reintento).toEqual({ tipo: 'ok', cantidad: 1 });
      expect(loteEnviado(1).editar).toEqual([]);
      expect(loteEnviado(1).agregar.map((a) => a.rut)).toEqual([RUT_NUEVO]);
      expect(store.filas().find((f) => f.rut === EX_A.rut)).toMatchObject({ motivo: 'Del otro', st: null });
    });

    it('"mantener el mío" reenvía mi edición sobre la versión del servidor y la audita como sobrescritura', async () => {
      store.editar(EX_A.rut, { ...datos, motivo: 'Mío' });
      const nueva = modificada(EX_A, 2, { motivo: 'Del otro' });
      api.guardar.mockRejectedValueOnce(conflicto([{ operacion: 'editar', indice: 0, servidor: sinRut(nueva) }]));
      const r = await store.guardar();
      if (r.tipo !== 'conflicto') throw new Error('se esperaba conflicto');

      api.guardar.mockResolvedValueOnce(
        respuestaGuardado([modificada(EX_A, 3, { motivo: 'Mío', vigenteHasta: null })]),
      );
      const reintento = await store.resolverConflictos(r.conflictos, { [EX_A.rut]: 'mio' });

      expect(reintento.tipo).toBe('ok');
      expect(loteEnviado(1).editar).toEqual([
        { rut: EX_A.rut, ...datos, motivo: 'Mío', version: 2, sobrescribe: 'luis.perez@demo.local v2' },
      ]);
      expect(store.cantidad()).toBe(0);
    });

    it('editar un RUT que otro ya quitó (servidor null): "usar el suyo" lo deja fuera; "mío" lo agrega de nuevo', async () => {
      store.editar(EX_A.rut, { ...datos, motivo: 'Mío' });
      api.guardar.mockRejectedValueOnce(conflicto([{ operacion: 'editar', indice: 0, servidor: null }]));
      const r = await store.guardar();
      if (r.tipo !== 'conflicto') throw new Error('se esperaba conflicto');
      expect(r.conflictos[0]).toMatchObject({ rut: EX_A.rut, servidor: null });
      expect(store.base().some((e) => e.rut === EX_A.rut)).toBe(false);
      expect(store.filas().find((f) => f.rut === EX_A.rut)?.st).toBe('nuevo');

      api.guardar.mockResolvedValueOnce(respuestaGuardado([EX_A]));
      await store.resolverConflictos(r.conflictos, { [EX_A.rut]: 'mio' });
      expect(loteEnviado(1).agregar.map((a) => a.rut)).toEqual([EX_A.rut]);
    });

    it('quitar un RUT que otro ya quitó: no queda nada por hacer', async () => {
      store.quitar(EX_B.rut);
      api.guardar.mockRejectedValueOnce(conflicto([{ operacion: 'quitar', indice: 0, servidor: null }]));
      const r = await store.guardar();
      expect(r.tipo).toBe('conflicto');
      expect(store.cantidad()).toBe(0);
    });

    it('un conflicto con un índice que no existe en el lote es un error, no un modal', async () => {
      store.quitar(EX_B.rut);
      api.guardar.mockRejectedValueOnce(conflicto([{ operacion: 'editar', indice: 3, servidor: null }]));
      expect((await store.guardar()).tipo).toBe('error');
    });
  });

  describe('descartar y reiniciar', () => {
    it('descartar vuelve a lo guardado', () => {
      store.agregar([RUT_NUEVO], datos);
      store.quitar(EX_B.rut);
      store.descartar();
      expect(store.cantidad()).toBe(0);
      expect(store.filas()).toHaveLength(3);
    });

    it('reiniciar (cierre de sesión) vacía todo y descarta una carga en vuelo', async () => {
      store.agregar([RUT_NUEVO], datos);
      let resolver!: (l: typeof LISTA_DEMO) => void;
      api.listarTodas.mockReturnValueOnce(new Promise((r) => (resolver = r)));
      const carga = store.cargar();
      store.reiniciar();
      resolver(LISTA_DEMO);
      await carga;
      expect(store.cargada()).toBe(false);
      expect(store.base()).toEqual([]);
      expect(store.cantidad()).toBe(0);
    });

    it('recargar con cambios sin guardar conserva los cambios y refresca lo guardado', async () => {
      store.quitar(EX_B.rut);
      api.listarTodas.mockResolvedValue([modificada(EX_A, 2), EX_B]);
      await store.cargar();
      expect(store.base().map((e) => e.rut)).toEqual([EX_A.rut, EX_B.rut]);
      expect(store.cantidad()).toBe(1);
      expect(store.filas().find((f) => f.rut === EX_B.rut)?.st).toBe('quitado');
    });
  });
});

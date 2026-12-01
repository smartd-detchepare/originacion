import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { GuardarCambiosSchema, rel, type GuardarCambios, type ItemConfig } from '@originacion/contracts';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../core/auth/auth.testing';
import { Reloj } from '../shared/reloj/reloj';
import { canon } from './canon';
import { ConfiguracionApi, ErrorGuardar } from './configuracion.api';
import { ConfiguracionStore } from './configuracion.store';
import {
  AHORA_DEMO,
  ITEMS_DEMO,
  N_CUOTAS,
  PROCESO,
  MIE_23_30,
  P_FULL,
  R_MORA,
  R_RENTA,
  conVersion,
  respuestaDemo,
} from './configuracion.testing';

describe('canon', () => {
  it('no depende del orden de las claves ni de los campos undefined, sí del orden de los arreglos', () => {
    expect(canon({ on: true, meses: 1, monto: 5 })).toBe(canon({ monto: 5, meses: 1, on: true }));
    expect(canon({ on: true, meses: 1 })).toBe(canon({ on: true, meses: 1, monto: undefined }));
    expect(canon({ value: [2, 17] })).not.toBe(canon({ value: [17, 2] }));
    expect(canon({ a: { b: 1, c: 2 } })).toBe(canon({ a: { c: 2, b: 1 } }));
  });
});

describe('ConfiguracionStore', () => {
  let store: ConfiguracionStore;
  let auth: AuthFake;
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  const loteEnviado = (): GuardarCambios => api.guardar.mock.calls[0]?.[0];

  beforeEach(async () => {
    api.leer.mockReset().mockResolvedValue(respuestaDemo());
    api.guardar.mockReset();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ConfiguracionApi, useValue: api }],
    });
    auth = TestBed.inject(AuthFake);
    auth.fijarUsuario(USUARIO_EDITOR);
    store = TestBed.inject(ConfiguracionStore);
    await store.cargar();
  });

  describe('cargar', () => {
    it('llena base y draft con todos los ítems, la versión global y la hora del servidor', () => {
      expect(store.cargada()).toBe(true);
      expect(Object.keys(store.base())).toHaveLength(ITEMS_DEMO.length);
      expect(store.draft()['r_renta_min']).toEqual(R_RENTA.data);
      expect(store.configVersion()).toBe(10);
      expect(store.ahora()).toBe(Date.parse(AHORA_DEMO));
      expect(store.dirtyIds()).toEqual([]);
    });

    it('el borrador es una copia: editarlo no altera la base', () => {
      store.aplicar('r_renta_min', { on: true, value: 3000000 });
      expect(store.base()['r_renta_min']?.data).toEqual({ on: true, value: 2200000 });
    });

    it('una carga que quedó en vuelo al cerrar sesión no escribe en el store', async () => {
      store.reiniciar();
      let resolver!: (r: ReturnType<typeof respuestaDemo>) => void;
      api.leer.mockReturnValueOnce(new Promise((r) => (resolver = r)));
      const carga = store.cargar();
      store.reiniciar();
      resolver(respuestaDemo());
      await carga;
      expect(store.cargada()).toBe(false);
      expect(store.items()).toEqual([]);
    });
  });

  describe('edición', () => {
    it('editar un ítem lo marca como sucio', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
    });

    it('volver al valor original lo limpia', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('r_renta_min', { on: true, value: 2200000 });
      expect(store.dirtyIds()).toEqual([]);
    });

    it('el valor original con otro orden de claves tampoco ensucia', () => {
      store.aplicar('r_mora_dir_cmf', { monto: 0, meses: 1, on: false });
      expect(store.dirtyIds()).toEqual([]);
    });

    it('un rango [desde, hasta] en otro orden sí es un cambio', () => {
      store.aplicar('p_ventana', { value: [17, 2] });
      expect(store.dirtyIds()).toEqual(['p_ventana']);
    });

    it('un ítem desconocido o el proceso no se editan en el borrador', () => {
      store.aplicar('no_existe', { on: true });
      store.aplicar('proceso', { activo: false, hasta: null });
      expect(store.dirtyIds()).toEqual([]);
      expect(store.draft()['proceso']).toEqual(PROCESO.data);
    });

    it('un Lector no puede editar', () => {
      auth.fijarUsuario(USUARIO_LECTOR);
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      expect(store.dirtyIds()).toEqual([]);
      expect(store.draft()['r_renta_min']).toEqual(R_RENTA.data);
    });
  });

  describe('descartar', () => {
    it('restaura el borrador desde la base y limpia overwrite', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 1, meses: 2 });
      store.descartar();
      expect(store.dirtyIds()).toEqual([]);
      expect(store.draft()['r_renta_min']).toEqual(R_RENTA.data);
      expect(store.draft()['n_BCO_DEU_CON_CUO']).toEqual(N_CUOTAS.data);
      expect(store.overwrite()).toEqual({});
    });

    it('si otro analista guardó un ítem editado, descartar carga su versión y limpia remote', () => {
      const suyo = conVersion(R_RENTA, 4, { on: true, value: 2800000 });
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([suyo]);
      store.descartar();
      expect(store.remote()).toEqual({});
      expect(store.base()['r_renta_min']).toEqual(suyo);
      expect(store.draft()['r_renta_min']).toEqual(suyo.data);
      expect(store.dirtyIds()).toEqual([]);
    });
  });

  describe('aplicarSync', () => {
    it('un ítem no editado se actualiza en base y draft, con aviso sin conflicto', () => {
      const nuevo = conVersion(R_RENTA, 4, { on: true, value: 2800000 }, 'Luis Pérez');
      const avisos = store.aplicarSync([nuevo]);
      expect(store.base()['r_renta_min']).toEqual(nuevo);
      expect(store.draft()['r_renta_min']).toEqual(nuevo.data);
      expect(store.remote()).toEqual({});
      expect(avisos).toEqual([
        { id: 'r_renta_min', nombre: R_RENTA.nombre, porNombre: 'Luis Pérez', version: 4, conflicto: false },
      ]);
      expect(store.avisos()).toEqual(avisos);
    });

    it('un ítem editado queda en remote como conflicto y el borrador no se toca', () => {
      const propio = { on: true, value: 2500000 };
      store.aplicar('r_renta_min', propio);
      const nuevo = conVersion(R_RENTA, 4, { on: true, value: 2800000 });
      const avisos = store.aplicarSync([nuevo]);
      expect(store.remote()['r_renta_min']).toEqual(nuevo);
      expect(store.draft()['r_renta_min']).toEqual(propio);
      expect(store.base()['r_renta_min']?.version).toBe(3);
      expect(avisos.map((a) => a.conflicto)).toEqual([true]);
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
    });

    it('no repite el aviso de la misma versión en conflicto, pero sí avisa de una más nueva', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      expect(store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })])).toEqual([]);
      const v5 = conVersion(R_RENTA, 5, { on: true, value: 2900000 });
      expect(store.aplicarSync([v5]).map((a) => a.conflicto)).toEqual([true]);
      expect(store.remote()['r_renta_min']).toEqual(v5);
    });

    it('ignora versiones iguales o anteriores a las conocidas (p. ej. el eco de un guardado propio)', () => {
      expect(store.aplicarSync([R_RENTA, conVersion(R_RENTA, 2, { on: true, value: 1 })])).toEqual([]);
      expect(store.base()['r_renta_min']).toEqual(R_RENTA);
    });

    it('el proceso siempre se actualiza (no tiene borrador propio)', () => {
      const detenido = conVersion(PROCESO, 4, { activo: false, hasta: '2026-07-30' });
      const avisos = store.aplicarSync([detenido]);
      expect(store.base()['proceso']).toEqual(detenido);
      expect(avisos[0]?.conflicto).toBe(false);
    });

    it('al volver al valor original con un conflicto pendiente, adopta la versión del servidor', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      const suyo = conVersion(R_RENTA, 4, { on: true, value: 2800000 });
      store.aplicarSync([suyo]);
      store.aplicar('r_renta_min', { on: true, value: 2200000 });
      expect(store.remote()).toEqual({});
      expect(store.base()['r_renta_min']).toEqual(suyo);
      expect(store.draft()['r_renta_min']).toEqual(suyo.data);
      expect(store.dirtyIds()).toEqual([]);
    });

    it('un ítem nuevo (desconocido) se incorpora', () => {
      const nuevo = { ...N_CUOTAS, id: 'n_NUEVA', version: 1, nombre: 'NUEVA' };
      store.aplicarSync([nuevo]);
      expect(store.base()['n_NUEVA']).toEqual(nuevo);
      expect(store.draft()['n_NUEVA']).toEqual(nuevo.data);
    });

    it('recibirSync avanza configVersion (sin retroceder), la hora del servidor y aplica los ítems', () => {
      const nuevo = conVersion(R_RENTA, 4, { on: true, value: 2800000 });
      store.recibirSync({ items: [nuevo], configVersion: 11, ahora: '2026-07-15T14:00:02.000Z' });
      expect(store.configVersion()).toBe(11);
      expect(store.ahora()).toBe(Date.parse('2026-07-15T14:00:02.000Z'));
      store.recibirSync({ items: [], configVersion: 5, ahora: '2026-07-15T14:00:04.000Z' });
      expect(store.configVersion()).toBe(11);
    });
  });

  describe('reloj único (hora del servidor)', () => {
    afterEach(() => vi.useRealTimers());

    it('el bloqueo y los KPI usan la hora del servidor aunque la del cliente esté fuera de la ventana', async () => {
      // Cliente: miércoles 10:00 en Santiago (fuera del bloqueo 23→4). Servidor: 23:30 (dentro).
      vi.useFakeTimers({ now: Date.parse(AHORA_DEMO), toFake: ['Date'] });
      store.reiniciar();
      api.leer.mockResolvedValue(respuestaDemo({ ahora: new Date(MIE_23_30).toISOString() }));
      await store.cargar();
      expect(store.ahora()).toBe(MIE_23_30);
      expect(store.bloqueo().locked).toBe(true);
      expect(store.puedeEditar()).toBe(false);
      expect(TestBed.inject(Reloj).ahora()).toBe(store.ahora());
    });

    it('el desfase se actualiza con cada sondeo', () => {
      vi.useFakeTimers({ now: Date.parse(AHORA_DEMO), toFake: ['Date'] });
      store.recibirSync({ items: [], configVersion: 10, ahora: new Date(MIE_23_30).toISOString() });
      expect(store.puedeEditar()).toBe(false);
      // Un sondeo posterior trae una hora del servidor fuera de la ventana: vuelve a editar.
      store.recibirSync({ items: [], configVersion: 10, ahora: AHORA_DEMO });
      expect(store.ahora()).toBe(Date.parse(AHORA_DEMO));
      expect(store.puedeEditar()).toBe(true);
    });
  });

  describe('cambios por sección y CAMBIOS_PENDIENTES', () => {
    it('cuenta los ítems sucios por sección; el total es el de dirtyIds', () => {
      expect(store.cambiosPorSeccion()).toEqual({ restricciones: 0, novedades: 0, excepciones: 0, parametros: 0 });
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('r_mora_dir_cmf', { on: true, meses: 3, monto: 0 });
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 });
      store.aplicar('p_full', { value: '2026-08-01' });
      expect(store.cambiosPorSeccion()).toEqual({ restricciones: 2, novedades: 1, excepciones: 0, parametros: 1 });
      expect(store.dirtyIds()).toHaveLength(4);
    });

    it('provideConfiguracion reemplaza CAMBIOS_PENDIENTES con el total de ítems sucios', async () => {
      const { CAMBIOS_PENDIENTES } = await import('../core/auth/cambios-pendientes');
      const { provideConfiguracion } = await import('./provide-configuracion');
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          ...PROVIDERS_AUTH_FAKE,
          { provide: ConfiguracionApi, useValue: api },
          provideConfiguracion(),
        ],
      });
      TestBed.inject(AuthFake).fijarUsuario(USUARIO_EDITOR);
      const nuevo = TestBed.inject(ConfiguracionStore);
      await nuevo.cargar();
      const pendientes = TestBed.inject(CAMBIOS_PENDIENTES);
      expect(pendientes()).toBe(0);
      nuevo.aplicar('r_renta_min', { on: true, value: 2500000 });
      nuevo.aplicar('p_full', { value: '2026-08-01' });
      expect(pendientes()).toBe(2);
    });
  });

  describe('kpis', () => {
    it('cuenta restricciones y novedades activas según el borrador, con porcentaje y detalles', () => {
      expect(store.kpis().restricciones).toEqual({ activas: 1, total: 2, pct: 50, porConfirmar: 1 });
      expect(store.kpis().novedades).toEqual({ activas: 1, total: 2, pct: 50, conUmbral: 1 });
      store.aplicar('r_mora_dir_cmf', { on: true, meses: 1, monto: 0 });
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 });
      expect(store.kpis().restricciones.activas).toBe(2);
      expect(store.kpis().restricciones.pct).toBe(100);
      expect(store.kpis().novedades).toMatchObject({ activas: 0, conUmbral: 0 });
    });

    it('la ejecución de hoy usa execInfo con la hora del servidor y p_full', () => {
      // Miércoles 15-07-2026 en Santiago, p_full vigente: diaria con FULL.
      expect(store.kpis().ejecucion).toMatchObject({ label: 'Novedades clientes · FULL', state: 'ok' });
      // Sábado 18-07-2026.
      store.recibirSync({ items: [], configVersion: 10, ahora: '2026-07-18T16:00:00.000Z' });
      expect(store.kpis().ejecucion).toMatchObject({ label: 'Sin ejecución', state: 'idle' });
      // Proceso detenido.
      store.aplicarSync([conVersion(PROCESO, 4, { activo: false, hasta: null })]);
      expect(store.kpis().ejecucion).toMatchObject({ label: 'Detenida', state: 'stop' });
    });

    it('p_full ya vencido no agrega FULL', () => {
      store.aplicarSync([conVersion(P_FULL, 4, { value: '2026-07-01' })]);
      expect(store.kpis().ejecucion?.label).toBe('Novedades clientes');
    });

    it('la última modificación es la del ítem más reciente de la base', () => {
      expect(store.kpis().ultimaModificacion).toEqual({
        en: PROCESO.en,
        por: PROCESO.por,
        porNombre: PROCESO.porNombre,
      });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 1 }, 'Luis Pérez')]);
      expect(store.kpis().ultimaModificacion?.porNombre).toBe('Luis Pérez');
      expect(rel(Date.parse(store.kpis().ultimaModificacion?.en ?? ''), store.ahora())).toBe('hace 1 min');
    });

    it('sin datos no hay ejecución ni última modificación', () => {
      store.reiniciar();
      expect(store.kpis().ejecucion).toBeNull();
      expect(store.kpis().ultimaModificacion).toBeNull();
      expect(store.kpis().restricciones).toMatchObject({ activas: 0, total: 0, pct: 0 });
    });
  });

  describe('construirLote', () => {
    it('sin cambios no hay lote', () => {
      expect(store.construirLote()).toBeNull();
    });

    it('arma cambios con la versión base, los datos del borrador y el comentario recortado', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('p_full', { value: '2026-08-01' });
      const lote = store.construirLote('  Ajuste de renta  ');
      expect(lote).toEqual({
        comentario: 'Ajuste de renta',
        cambios: [
          { id: 'r_renta_min', version: 3, data: { on: true, value: 2500000 } },
          { id: 'p_full', version: 3, data: { value: '2026-08-01' } },
        ],
      });
      expect(GuardarCambiosSchema.safeParse(lote).success).toBe(true);
    });

    it('sin comentario no lo incluye; usa la versión de la base actualizada, no la original', () => {
      store.aplicar('r_mora_dir_cmf', { on: true, meses: 3, monto: 0 });
      store.aplicarSync([conVersion(N_CUOTAS, 7, { on: true, monto: 1, meses: 1 })]);
      const lote = store.construirLote('   ');
      expect(lote).toEqual({ cambios: [{ id: 'r_mora_dir_cmf', version: 3, data: { on: true, meses: 3, monto: 0 } }] });
    });

    it('incluye sobrescribe de los conflictos resueltos con "mantener el mío"', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      const lote = store.construirLote();
      expect(lote?.cambios[0]).not.toHaveProperty('sobrescribe');
      store.fijarSobrescritura('r_renta_min', 'Ana Rojas v7');
      expect(store.construirLote()?.cambios[0]).toMatchObject({ id: 'r_renta_min', sobrescribe: 'Ana Rojas v7' });
    });

    it('descartar quita sobrescribe y deja de haber lote', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.descartar();
      expect(store.construirLote()).toBeNull();
    });
  });

  describe('guardarProceso', () => {
    const LOTE_ID = '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c11';
    const detenido = { activo: false, hasta: '2026-07-20' };
    const servidor = (data: { activo: boolean; hasta: string | null }) => ({
      data,
      version: 6,
      por: 'luis.perez@demo.local',
      porNombre: 'Luis Pérez',
      en: '2026-07-15T13:59:00.000Z',
    });

    it('envía solo el ítem proceso con su versión y el comentario, y adopta el resultado en base y draft', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 }); // cambio sin guardar de otro ítem
      const nuevo = conVersion(PROCESO, 4, detenido, 'Pedro Soto');
      api.guardar.mockResolvedValue({ items: [nuevo], configVersion: 11, loteId: LOTE_ID });

      const resultado = await store.guardarProceso({ activo: false, hasta: '2026-07-20' }, '  por mantención ');

      const lote = loteEnviado();
      expect(GuardarCambiosSchema.safeParse(lote).success).toBe(true);
      expect(lote).toEqual({
        comentario: 'por mantención',
        cambios: [{ id: 'proceso', version: PROCESO.version, data: detenido }],
      });
      expect(resultado).toEqual({ tipo: 'ok', item: nuevo });
      expect(store.base()['proceso']).toEqual(nuevo);
      expect(store.draft()['proceso']).toEqual(detenido);
      // el borrador de otros ítems no se toca ni se guarda con el proceso
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
      // no avanza configVersion: los cambios ajenos intermedios llegan por el sondeo
      expect(store.configVersion()).toBe(10);
      expect(store.guardandoProceso()).toBe(false);
    });

    it('reactivar normaliza `hasta` a null y omite el comentario vacío', async () => {
      api.guardar.mockResolvedValue({
        items: [conVersion(PROCESO, 4, { activo: true, hasta: null })],
        configVersion: 11,
        loteId: LOTE_ID,
      });
      await store.guardarProceso({ activo: true }, '');
      expect(loteEnviado()).toEqual({
        cambios: [{ id: 'proceso', version: PROCESO.version, data: { activo: true, hasta: null } }],
      });
    });

    it('usa la versión base indicada (la que el usuario vio al decidir)', async () => {
      api.guardar.mockResolvedValue({ items: [conVersion(PROCESO, 9, detenido)], configVersion: 11, loteId: LOTE_ID });
      await store.guardarProceso(detenido, undefined, 2);
      expect(loteEnviado().cambios[0]?.version).toBe(2);
    });

    it('409: adopta la versión del servidor en base y draft y lo informa como conflicto', async () => {
      api.guardar.mockRejectedValue(
        new ErrorGuardar(409, {
          code: 'CONFLICTO',
          conflictos: [{ id: 'proceso', servidor: servidor({ activo: false, hasta: null }) }],
        }),
      );
      const resultado = await store.guardarProceso(detenido);
      expect(resultado.tipo).toBe('conflicto');
      expect(store.base()['proceso']).toMatchObject({
        version: 6,
        porNombre: 'Luis Pérez',
        data: { activo: false, hasta: null },
      });
      expect(store.draft()['proceso']).toEqual({ activo: false, hasta: null });
      expect(store.guardandoProceso()).toBe(false);
    });

    it('423 y otros errores no tocan el estado; 403 se informa como sin permiso', async () => {
      api.guardar.mockRejectedValueOnce(
        new ErrorGuardar(423, { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-07-16T08:00:00.000Z' }),
      );
      expect((await store.guardarProceso(detenido)).tipo).toBe('bloqueo');
      api.guardar.mockRejectedValueOnce(new ErrorGuardar(403, { code: 'SIN_PERMISO' }));
      expect((await store.guardarProceso(detenido)).tipo).toBe('sin-permiso');
      api.guardar.mockRejectedValueOnce(new Error('red'));
      expect((await store.guardarProceso(detenido)).tipo).toBe('error');
      expect(store.base()['proceso']).toEqual(PROCESO);
      expect(store.guardandoProceso()).toBe(false);
    });

    it('un Lector no llama a la API', async () => {
      auth.fijarUsuario(USUARIO_LECTOR);
      expect((await store.guardarProceso(detenido)).tipo).toBe('sin-permiso');
      expect(api.guardar).not.toHaveBeenCalled();
    });
  });
  describe('guardarLimites', () => {
    const LOTE_ID = '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c12';
    const nuevo = conVersion(R_RENTA, 4, { on: true, value: 3000000, max: 3000000 });

    it('envía solo ese ítem con su versión base y la data con los límites; adopta el resultado en base y draft', async () => {
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 }); // otro ítem sucio: no se toca
      api.guardar.mockResolvedValue({ items: [nuevo], configVersion: 11, loteId: LOTE_ID });
      const resultado = await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 });
      const lote = loteEnviado();
      expect(GuardarCambiosSchema.safeParse(lote).success).toBe(true);
      expect(lote).toEqual({
        cambios: [{ id: 'r_renta_min', version: R_RENTA.version, data: { on: true, value: 2200000, max: 3000000 } }],
      });
      expect(resultado).toEqual({ tipo: 'ok', item: nuevo });
      expect(store.base()['r_renta_min']).toEqual(nuevo);
      expect(store.draft()['r_renta_min']).toEqual(nuevo.data);
      expect(store.dirtyIds()).toEqual(['n_BCO_DEU_CON_CUO']);
    });

    it('409: adopta la versión del servidor y lo informa como conflicto', async () => {
      api.guardar.mockRejectedValue(
        new ErrorGuardar(409, {
          code: 'CONFLICTO',
          conflictos: [
            {
              id: 'r_renta_min',
              servidor: {
                data: { on: true, value: 2800000 },
                version: 7,
                por: 'luis.perez@demo.local',
                porNombre: 'Luis Pérez',
                en: '2026-07-15T13:59:00.000Z',
              },
            },
          ],
        }),
      );
      const resultado = await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 });
      expect(resultado.tipo).toBe('conflicto');
      expect(store.base()['r_renta_min']).toMatchObject({ version: 7, data: { on: true, value: 2800000 } });
      expect(store.draft()['r_renta_min']).toEqual({ on: true, value: 2800000 });
    });

    it('con la barra sucia en el borrador no llama a la API ni cambia nada', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      const resultado = await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 });
      expect(resultado).toEqual({ tipo: 'sucio' });
      expect(api.guardar).not.toHaveBeenCalled();
      expect(store.draft()['r_renta_min']).toEqual({ on: true, value: 2500000 });
    });

    it('400 informa el mensaje; 423, 403 y otros errores no tocan el estado', async () => {
      api.guardar.mockRejectedValueOnce(
        new ErrorGuardar(400, {
          code: 'VALIDACION',
          errores: [{ ruta: 'cambios.0.data.max', mensaje: 'El máximo debe ser mayor que el mínimo' }],
        }),
      );
      expect(await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 })).toEqual({
        tipo: 'validacion',
        mensaje: 'El máximo debe ser mayor que el mínimo',
      });
      api.guardar.mockRejectedValueOnce(
        new ErrorGuardar(423, { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-07-16T08:00:00.000Z' }),
      );
      expect((await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 })).tipo).toBe('bloqueo');
      api.guardar.mockRejectedValueOnce(new ErrorGuardar(403, { code: 'SIN_PERMISO' }));
      expect((await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 })).tipo).toBe('sin-permiso');
      api.guardar.mockRejectedValueOnce(new Error('red'));
      expect((await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 })).tipo).toBe('error');
      expect(store.base()['r_renta_min']).toEqual(R_RENTA);
    });

    it('una ventana sin monto no es una barra: error sin llamar a la API', async () => {
      const sin = { ...R_MORA, definicion: { buckets: [1], hasMonto: false } } as ItemConfig;
      api.leer.mockResolvedValue(respuestaDemo({ items: [sin] }));
      await store.cargar();
      expect((await store.guardarLimites('r_mora_dir_cmf', { min: 0, max: 100000 })).tipo).toBe('error');
      expect(api.guardar).not.toHaveBeenCalled();
    });

    it('un ítem que no es una barra no llama a la API; un Lector tampoco', async () => {
      expect((await store.guardarLimites('p_full', { min: 0, max: 100000 })).tipo).toBe('error');
      auth.fijarUsuario(USUARIO_LECTOR);
      expect((await store.guardarLimites('r_renta_min', { min: 0, max: 3000000 })).tipo).toBe('sin-permiso');
      expect(api.guardar).not.toHaveBeenCalled();
    });
  });

  describe('aplicarSync parcial y destellos', () => {
    it('un sondeo sin novedades o con versiones viejas no escribe ninguna señal', () => {
      const { base, draft, remote, avisos, destellos } = {
        base: store.base(),
        draft: store.draft(),
        remote: store.remote(),
        avisos: store.avisos(),
        destellos: store.destellos(),
      };
      store.aplicarSync([]);
      store.aplicarSync([R_RENTA]);
      expect(store.base()).toBe(base);
      expect(store.draft()).toBe(draft);
      expect(store.remote()).toBe(remote);
      expect(store.avisos()).toBe(avisos);
      expect(store.destellos()).toBe(destellos);
    });

    it('un cambio remoto sobre un ítem editado solo escribe `remote`: base y borrador conservan su referencia', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      const base = store.base();
      const draft = store.draft();
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      expect(store.base()).toBe(base);
      expect(store.draft()).toBe(draft);
      expect(Object.keys(store.remote())).toEqual(['r_renta_min']);
    });

    it('un ítem sin cambios propios no toca `remote`', () => {
      const remote = store.remote();
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      expect(store.remote()).toBe(remote);
    });

    it('sube el contador de destellos de cada ítem actualizado (también el que queda en conflicto)', () => {
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 });
      store.aplicarSync([
        conVersion(R_RENTA, 4, { on: true, value: 2800000 }),
        conVersion(N_CUOTAS, 4, { on: true, monto: 1, meses: 1 }),
      ]);
      expect(store.destellos()).toEqual({ r_renta_min: 1, n_BCO_DEU_CON_CUO: 1 });
      store.aplicarSync([conVersion(R_RENTA, 5, { on: true, value: 2900000 })]);
      expect(store.destellos()['r_renta_min']).toBe(2);
      expect(store.destellos()['n_BCO_DEU_CON_CUO']).toBe(1);
    });

    it('`remotos` describe el cambio ajeno con su texto, listo para mostrar', () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      expect(store.remotos()).toEqual({
        r_renta_min: { porNombre: 'Luis Pérez', version: 4, texto: 'Renta mínima: $2.800.000' },
      });
    });
  });

  describe('guardar', () => {
    const LOTE_ID = '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c11';
    const servidor = (data: R, version = 4) => ({
      data,
      version,
      por: 'luis.perez@demo.local',
      porNombre: 'Luis Pérez',
      en: '2026-07-15T13:59:00.000Z',
    });
    type R = { on: boolean; value: number };

    it('sin cambios no llama a la API', async () => {
      expect(await store.guardar()).toEqual({ tipo: 'sin-cambios' });
      expect(api.guardar).not.toHaveBeenCalled();
    });

    it('200: envía todos los ítems sucios con su versión; la respuesta pasa a base y limpia dirty, remote y overwrite', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('p_full', { value: '2026-08-01' });
      const guardados = [
        { ...R_RENTA, version: 4, data: { on: true, value: 2500000 }, porNombre: 'Pedro Soto' },
        { ...P_FULL, version: 4, data: { value: '2026-08-01' }, porNombre: 'Pedro Soto' },
      ];
      api.guardar.mockResolvedValue({ items: guardados, configVersion: 12, loteId: LOTE_ID });

      const resultado = await store.guardar('  Ajuste  ');

      expect(GuardarCambiosSchema.safeParse(loteEnviado()).success).toBe(true);
      expect(loteEnviado()).toEqual({
        comentario: 'Ajuste',
        cambios: [
          { id: 'r_renta_min', version: 3, data: { on: true, value: 2500000 } },
          { id: 'p_full', version: 3, data: { value: '2026-08-01' } },
        ],
      });
      expect(resultado).toMatchObject({ tipo: 'ok', cantidad: 2 });
      expect(store.base()['r_renta_min']?.version).toBe(4);
      expect(store.base()['p_full']?.data).toEqual({ value: '2026-08-01' });
      expect(store.dirtyIds()).toEqual([]);
      expect(store.guardando()).toBe(false);
      // los ítems de otros no se tocan y configVersion no avanza (lo ajeno llega por el sondeo)
      expect(store.base()['n_BCO_DEU_CON_CUO']).toEqual(N_CUOTAS);
      expect(store.configVersion()).toBe(10);
    });

    it('200: lo que se editó mientras se guardaba sigue sucio', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      let responder!: (r: unknown) => void;
      api.guardar.mockReturnValue(new Promise((r) => (responder = r)));
      const guardado = store.guardar();
      expect(store.guardando()).toBe(true);
      store.aplicar('r_renta_min', { on: true, value: 2600000 });
      responder({
        items: [{ ...R_RENTA, version: 4, data: { on: true, value: 2500000 } }],
        configVersion: 11,
        loteId: LOTE_ID,
      });
      await guardado;
      expect(store.base()['r_renta_min']?.data).toEqual({ on: true, value: 2500000 });
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
    });

    it('no admite un segundo guardado mientras hay uno en curso', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      let responder!: (r: unknown) => void;
      api.guardar.mockReturnValue(new Promise((r) => (responder = r)));
      const primero = store.guardar();
      expect(await store.guardar()).toEqual({ tipo: 'ocupado' });
      responder({ items: [], configVersion: 11, loteId: LOTE_ID });
      await primero;
      expect(api.guardar).toHaveBeenCalledTimes(1);
    });

    it('409: no cambia base ni borrador, deja la versión del servidor en remote y devuelve los conflictos', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('p_full', { value: '2026-08-01' });
      api.guardar.mockRejectedValue(
        new ErrorGuardar(409, {
          code: 'CONFLICTO',
          conflictos: [{ id: 'r_renta_min', servidor: servidor({ on: true, value: 2800000 }) }],
        }),
      );
      const resultado = await store.guardar();
      if (resultado.tipo !== 'conflicto') {
        throw new Error('se esperaba un conflicto');
      }
      expect(resultado.conflictos).toHaveLength(1);
      expect(resultado.conflictos[0]).toMatchObject({
        id: 'r_renta_min',
        mio: { on: true, value: 2500000 },
        servidor: { version: 4, porNombre: 'Luis Pérez', data: { on: true, value: 2800000 }, nombre: R_RENTA.nombre },
      });
      expect(store.remote()['r_renta_min']?.version).toBe(4);
      expect(store.base()['r_renta_min']?.version).toBe(3);
      expect(store.draft()['r_renta_min']).toEqual({ on: true, value: 2500000 });
      expect(store.dirtyIds()).toEqual(['r_renta_min', 'p_full']);
      expect(store.guardando()).toBe(false);
    });

    it('409 con un valor que no cumple el contrato del tipo se informa como error (no se muestra un conflicto roto)', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      api.guardar.mockRejectedValue(
        new ErrorGuardar(409, {
          code: 'CONFLICTO',
          conflictos: [{ id: 'r_renta_min', servidor: servidor({ on: true, value: 'x' as unknown as number }) }],
        }),
      );
      expect((await store.guardar()).tipo).toBe('error');
      expect(store.remote()).toEqual({});
    });

    it('423 y otros errores no tocan el estado; 403 se informa como sin permiso', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      api.guardar.mockRejectedValueOnce(
        new ErrorGuardar(423, { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-07-16T08:00:00.000Z' }),
      );
      expect((await store.guardar()).tipo).toBe('bloqueo');
      api.guardar.mockRejectedValueOnce(new ErrorGuardar(403, { code: 'SIN_PERMISO' }));
      expect((await store.guardar()).tipo).toBe('sin-permiso');
      api.guardar.mockRejectedValueOnce(
        new ErrorGuardar(400, { code: 'VALIDACION', errores: [{ ruta: 'cambios.0.data', mensaje: 'fuera de rango' }] }),
      );
      expect((await store.guardar()).tipo).toBe('error');
      api.guardar.mockRejectedValueOnce(new Error('red'));
      expect((await store.guardar()).tipo).toBe('error');
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
      expect(store.guardando()).toBe(false);
    });

    it('un Lector no llama a la API', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      auth.fijarUsuario(USUARIO_LECTOR);
      expect((await store.guardar()).tipo).toBe('sin-permiso');
      expect(api.guardar).not.toHaveBeenCalled();
    });
  });

  describe('resolverConflictos y sobrescritura', () => {
    const LOTE_ID = '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c11';
    const suyo = conVersion(R_RENTA, 7, { on: true, value: 2800000 });

    beforeEach(() => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([suyo]); // el otro analista guardó v7: queda en remote
    });

    it('"mantener el mío": fija la sobrescritura, toma la versión del servidor como base y reintenta con `sobrescribe`', async () => {
      api.guardar.mockResolvedValue({
        items: [{ ...R_RENTA, version: 8, data: { on: true, value: 2500000 } }],
        configVersion: 12,
        loteId: LOTE_ID,
      });
      const resultado = await store.resolverConflictos({ r_renta_min: 'mio' }, 'Mi comentario');
      expect(loteEnviado()).toEqual({
        comentario: 'Mi comentario',
        cambios: [{ id: 'r_renta_min', version: 7, data: { on: true, value: 2500000 }, sobrescribe: 'Luis Pérez v7' }],
      });
      expect(GuardarCambiosSchema.safeParse(loteEnviado()).success).toBe(true);
      expect(resultado).toMatchObject({ tipo: 'ok', cantidad: 1 });
      expect(store.remote()).toEqual({});
      expect(store.overwrite()).toEqual({});
      expect(store.dirtyIds()).toEqual([]);
      expect(store.base()['r_renta_min']?.version).toBe(8);
    });

    it('"usar el suyo": descarta mi cambio de ese ítem, adopta el remoto y no llama a la API si no queda nada', async () => {
      const resultado = await store.resolverConflictos({ r_renta_min: 'suyo' });
      expect(resultado).toEqual({ tipo: 'sin-cambios' });
      expect(api.guardar).not.toHaveBeenCalled();
      expect(store.base()['r_renta_min']).toEqual(suyo);
      expect(store.draft()['r_renta_min']).toEqual(suyo.data);
      expect(store.remote()).toEqual({});
      expect(store.overwrite()).toEqual({});
    });

    it('mezcla: usa el suyo en un ítem y mantiene el mío en otro; los demás cambios se guardan', async () => {
      store.aplicar('p_full', { value: '2026-08-01' });
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 });
      store.aplicarSync([conVersion(N_CUOTAS, 5, { on: true, monto: 1, meses: 1 })]);
      api.guardar.mockResolvedValue({ items: [], configVersion: 12, loteId: LOTE_ID });
      await store.resolverConflictos({ r_renta_min: 'suyo', n_BCO_DEU_CON_CUO: 'mio' });
      expect(loteEnviado().cambios.map((c) => [c.id, c.version, c.sobrescribe])).toEqual([
        ['n_BCO_DEU_CON_CUO', 5, 'Luis Pérez v5'],
        ['p_full', 3, undefined],
      ]);
    });

    it('si mi valor coincide con el del otro, "mantener el mío" no deja nada por guardar ni sobrescritura', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2800000 }); // igual a lo que guardó el otro
      const resultado = await store.resolverConflictos({ r_renta_min: 'mio' });
      // ya no hay diferencia entre mi borrador y la versión del servidor: nada que guardar ni que sobrescribir
      expect(resultado.tipo).toBe('sin-cambios');
      expect(store.overwrite()).toEqual({});
    });

    it('un nuevo 409 en el reintento devuelve otro conflicto con la versión más nueva', async () => {
      api.guardar.mockRejectedValue(
        new ErrorGuardar(409, {
          code: 'CONFLICTO',
          conflictos: [
            {
              id: 'r_renta_min',
              servidor: {
                data: { on: true, value: 2900000 },
                version: 8,
                por: 'ana.rojas@demo.local',
                porNombre: 'Ana Rojas',
                en: '2026-07-15T13:59:30.000Z',
              },
            },
          ],
        }),
      );
      const resultado = await store.resolverConflictos({ r_renta_min: 'mio' });
      expect(resultado.tipo).toBe('conflicto');
      expect(store.remote()['r_renta_min']?.version).toBe(8);
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
    });

    it('fijarSobrescritura exige permiso de edición y un cambio remoto del ítem', () => {
      store.fijarSobrescritura('n_BCO_DEU_CON_CUO', 'X v1'); // sin remote
      expect(store.overwrite()).toEqual({});
      auth.fijarUsuario(USUARIO_LECTOR);
      store.fijarSobrescritura('r_renta_min', 'Luis Pérez v7');
      expect(store.overwrite()).toEqual({});
      auth.fijarUsuario(USUARIO_EDITOR);
      store.fijarSobrescritura('r_renta_min', 'Luis Pérez v7');
      expect(store.overwrite()).toEqual({ r_renta_min: 'Luis Pérez v7' });
    });

    it('usarRemoto adopta la versión del otro analista en ese ítem; un Lector no puede', () => {
      auth.fijarUsuario(USUARIO_LECTOR);
      store.usarRemoto('r_renta_min');
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
      auth.fijarUsuario(USUARIO_EDITOR);
      store.usarRemoto('r_renta_min');
      expect(store.dirtyIds()).toEqual([]);
      expect(store.base()['r_renta_min']).toEqual(suyo);
      expect(store.remote()).toEqual({});
    });
  });
});

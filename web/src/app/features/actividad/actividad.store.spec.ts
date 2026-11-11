import { TestBed } from '@angular/core/testing';
import type { Evento } from '@originacion/contracts';
import { Reloj } from '../../shared/reloj/reloj';
import { MIE_10_00 } from '../../state/configuracion.testing';
import { ActividadApi } from './actividad.api';
import { ActividadStore, ESPERA_BUSQUEDA_MS, FILAS_POR_PAGINA } from './actividad.store';
import { EJECUCION_DEMO, SESION_DEMO, eventoDemo, paginaDemo, resumenDemo } from './actividad.testing';

describe('ActividadStore', () => {
  const api = { resumen: vi.fn(), listar: vi.fn(), listarTodos: vi.fn() };
  let store: ActividadStore;

  /** Deja correr los efectos y las promesas pendientes. */
  async function asentar(): Promise<void> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(store.resumenCargando() || store.listaCargando()).toBe(false);
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    api.resumen.mockImplementation((desde: string, hasta: string) => Promise.resolve(resumenDemo(desde, hasta)));
    api.listar.mockResolvedValue(paginaDemo([eventoDemo('a')], 1));
    api.listarTodos.mockResolvedValue([]);
    TestBed.configureTestingModule({ providers: [ActividadStore, { provide: ActividadApi, useValue: api }] });
    TestBed.inject(Reloj).fijar(MIE_10_00); // hoy = 15-07-2026 en Santiago
    store = TestBed.inject(ActividadStore);
  });

  afterEach(() => vi.useRealTimers());

  describe('período', () => {
    it('empieza en los últimos 30 días, con hoy como último día, y pide resumen y listado con ese rango', async () => {
      await asentar();
      expect(store.rango()).toEqual({ desde: '2026-06-16', hasta: '2026-07-15' });
      expect(api.resumen).toHaveBeenCalledExactlyOnceWith('2026-06-16', '2026-07-15');
      expect(api.listar).toHaveBeenCalledExactlyOnceWith({
        desde: '2026-06-16',
        hasta: '2026-07-15',
        q: '',
        pagina: 1,
        tamano: FILAS_POR_PAGINA,
      });
    });

    it('7 y 90 días: el rango incluye hoy y vuelve a pedir los datos, desde la página 1', async () => {
      await asentar();
      store.irA(1);
      store.seleccionarPeriodo(7);
      await asentar();
      expect(store.rango()).toEqual({ desde: '2026-07-09', hasta: '2026-07-15' });
      expect(api.resumen).toHaveBeenLastCalledWith('2026-07-09', '2026-07-15');
      store.seleccionarPeriodo(90);
      await asentar();
      expect(store.rango()).toEqual({ desde: '2026-04-17', hasta: '2026-07-15' });
      expect(api.resumen).toHaveBeenLastCalledWith('2026-04-17', '2026-07-15');
    });

    it('personalizado: parte del rango actual (sin pedir de nuevo) y luego acepta fechas elegidas', async () => {
      await asentar();
      const llamadas = api.resumen.mock.calls.length;
      store.seleccionarPeriodo('custom');
      await asentar();
      expect(store.periodo()).toBe('custom');
      expect(store.rango()).toEqual({ desde: '2026-06-16', hasta: '2026-07-15' });
      expect(api.resumen).toHaveBeenCalledTimes(llamadas);

      store.fijarFechas('2026-07-01', '2026-07-10');
      await asentar();
      expect(api.resumen).toHaveBeenLastCalledWith('2026-07-01', '2026-07-10');
      expect(store.resumen()?.dias).toBe(10);
    });

    it('fechas al revés se intercambian; hasta no pasa de hoy; desde tampoco pasa de hasta', async () => {
      store.fijarFechas('2026-07-10', '2026-07-01');
      expect(store.rango()).toEqual({ desde: '2026-07-01', hasta: '2026-07-10' });
      store.fijarFechas('2026-07-01', '2026-08-30');
      expect(store.rango()).toEqual({ desde: '2026-07-01', hasta: '2026-07-15' });
      store.fijarFechas('2026-09-01', '2026-09-05');
      expect(store.rango()).toEqual({ desde: '2026-07-15', hasta: '2026-07-15' });
    });

    it('un período de más de 366 días se acorta por el inicio (límite de la API)', async () => {
      store.fijarFechas('2020-01-01', '2026-07-15');
      expect(store.rango()).toEqual({ desde: '2025-07-15', hasta: '2026-07-15' });
      await asentar();
      expect(api.resumen).toHaveBeenLastCalledWith('2025-07-15', '2026-07-15');
    });

    it('volver a un período predefinido descarta las fechas elegidas', () => {
      store.fijarFechas('2026-07-01', '2026-07-10');
      store.seleccionarPeriodo(7);
      expect(store.rango()).toEqual({ desde: '2026-07-09', hasta: '2026-07-15' });
      store.seleccionarPeriodo('custom');
      expect(store.rango()).toEqual({ desde: '2026-07-09', hasta: '2026-07-15' });
    });
  });

  describe('filtros y paginación', () => {
    it('tipo, usuario y sección van a la API y cada cambio vuelve a la página 1', async () => {
      api.listar.mockResolvedValue(paginaDemo([eventoDemo('a')], 40));
      await asentar();
      store.irA(3);
      await asentar();
      expect(api.listar).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 3 }));
      store.cambiarTipo('cambio');
      store.cambiarUsuario('Ana Rojas');
      store.cambiarSeccion('novedades');
      await asentar();
      expect(store.pagina()).toBe(1);
      expect(api.listar).toHaveBeenLastCalledWith({
        desde: '2026-06-16',
        hasta: '2026-07-15',
        q: '',
        tipo: 'cambio',
        usuario: 'Ana Rojas',
        seccion: 'novedades',
        pagina: 1,
        tamano: 15,
      });
    });

    it('pagina de a 15: total, páginas y fila inicial', async () => {
      api.listar.mockResolvedValue(paginaDemo([eventoDemo('a')], 31));
      await asentar();
      expect(store.paginas()).toBe(3);
      store.irA(3);
      expect(store.desdeFila()).toBe(30);
      store.irA(9);
      expect(store.pagina()).toBe(3);
      store.irA(0);
      expect(store.pagina()).toBe(1);
    });

    it('si la página pedida quedó fuera de rango, pide la última', async () => {
      api.listar.mockImplementation((c: { pagina: number }) =>
        Promise.resolve(c.pagina > 2 ? paginaDemo([], 20, c.pagina) : paginaDemo([eventoDemo('a')], 20, c.pagina)),
      );
      await asentar();
      store.pagina.set(5);
      await vi.waitFor(() => {
        TestBed.tick();
        expect(store.pagina()).toBe(2);
        expect(store.listaCargando()).toBe(false);
      });
      expect(store.eventos()).toHaveLength(1);
    });

    it('la búsqueda se envía con espera (debounce) y vuelve a la página 1', async () => {
      api.listar.mockResolvedValue(paginaDemo([eventoDemo('a')], 40));
      await asentar();
      store.irA(2);
      await asentar();
      api.listar.mockClear();
      vi.useFakeTimers();
      store.buscar('ca');
      store.buscar('cast');
      expect(store.busqueda()).toBe('cast');
      await vi.advanceTimersByTimeAsync(ESPERA_BUSQUEDA_MS - 1);
      TestBed.tick();
      expect(api.listar).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      TestBed.tick();
      expect(api.listar).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ q: 'cast', pagina: 1 }));
      expect(store.hayFiltros()).toBe(true);
    });

    it('limpiarFiltros deja todo como al inicio y cancela una búsqueda pendiente', async () => {
      await asentar();
      store.cambiarTipo('sesion');
      store.buscar('algo');
      store.limpiarFiltros();
      vi.useFakeTimers();
      await vi.advanceTimersByTimeAsync(ESPERA_BUSQUEDA_MS * 2);
      expect(store.busqueda()).toBe('');
      expect(store.tipo()).toBe('all');
      expect(store.hayFiltros()).toBe(false);
    });
  });

  describe('sección «Sistema» (resuelta en el cliente: ejecución y sesión no tienen sección)', () => {
    const lista = (...e: Evento[]) => e;

    it('sin tipo, junta ejecuciones y sesiones, las ordena por fecha y pagina en el cliente', async () => {
      api.listarTodos.mockImplementation((c: { tipo: string }) =>
        Promise.resolve(c.tipo === 'ejecucion' ? lista(EJECUCION_DEMO) : lista(SESION_DEMO)),
      );
      await asentar();
      store.cambiarSeccion('sistema');
      await asentar();
      expect(api.listarTodos).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'ejecucion' }));
      expect(api.listarTodos).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'sesion' }));
      expect(store.eventos().map((e) => e.id)).toEqual(['e-se', 'e-ej']);
      expect(store.total()).toBe(2);
    });

    it('con tipo ejecución o sesión pide solo ese tipo, paginado por la API y sin enviar sección', async () => {
      await asentar();
      store.cambiarSeccion('sistema');
      store.cambiarTipo('sesion');
      await asentar();
      expect(api.listar).toHaveBeenLastCalledWith({
        desde: '2026-06-16',
        hasta: '2026-07-15',
        q: '',
        tipo: 'sesion',
        pagina: 1,
        tamano: 15,
      });
    });

    it('con otro tipo (por ejemplo, cambio) no hay nada que pedir: lista vacía', async () => {
      await asentar();
      api.listar.mockClear();
      store.cambiarSeccion('sistema');
      store.cambiarTipo('cambio');
      await asentar();
      expect(store.eventos()).toEqual([]);
      expect(store.total()).toBe(0);
      expect(api.listarTodos).not.toHaveBeenCalled();
    });
  });

  describe('estados', () => {
    it('vacío con filtros: pide el total del período para "Mostrando 0 de N"', async () => {
      await asentar();
      api.listar.mockImplementation((c: { tamano: number }) =>
        Promise.resolve(c.tamano === 1 ? paginaDemo([eventoDemo('a')], 42, 1, 1) : paginaDemo([], 0)),
      );
      store.cambiarTipo('conflicto');
      await asentar();
      expect(store.eventos()).toEqual([]);
      expect(store.totalPeriodo()).toBe(42);
      expect(api.listar).toHaveBeenLastCalledWith({ desde: '2026-06-16', hasta: '2026-07-15', pagina: 1, tamano: 1 });
    });

    it('error del listado y del resumen, con reintento', async () => {
      api.listar.mockRejectedValueOnce(new Error('500'));
      api.resumen.mockRejectedValueOnce(new Error('500'));
      await asentar();
      expect(store.listaError()).toBe(true);
      expect(store.resumenError()).toBe(true);
      store.reintentarLista();
      store.reintentarResumen();
      await asentar();
      expect(store.listaError()).toBe(false);
      expect(store.resumenError()).toBe(false);
      expect(store.eventos()).toHaveLength(1);
      expect(store.resumen()?.kpis.cambios.valor).toBe(8);
    });

    it('descarta la respuesta de una consulta anterior que llega tarde', async () => {
      let resolverLenta!: (v: unknown) => void;
      api.listar.mockImplementationOnce(() => new Promise((r) => (resolverLenta = r)));
      TestBed.tick();
      api.listar.mockResolvedValueOnce(paginaDemo([eventoDemo('nueva')], 1));
      store.cambiarTipo('cambio');
      await asentar();
      resolverLenta(paginaDemo([eventoDemo('vieja')], 1));
      await new Promise((r) => setTimeout(r));
      expect(store.eventos().map((e) => e.id)).toEqual(['nueva']);
    });
  });
});

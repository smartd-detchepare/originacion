import { TestBed } from '@angular/core/testing';
import { VariablesApi } from './variables.api';
import { ESPERA_BUSQUEDA_MS, VariablesStore } from './variables.store';
import { C_CUOTAS, C_MORA, LISTA_DEMO, TABLAS_DEMO, respuestaLista } from './variables.testing';

describe('VariablesStore', () => {
  const api = { listar: vi.fn() };
  let store: VariablesStore;

  async function iniciar() {
    store = TestBed.runInInjectionContext(() => new VariablesStore());
    await esperar();
  }
  /** Deja correr el efecto de carga y las promesas pendientes. */
  async function esperar() {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(store.cargando()).toBe(false);
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    api.listar.mockResolvedValue(respuestaLista());
    TestBed.configureTestingModule({ providers: [{ provide: VariablesApi, useValue: api }] });
  });
  afterEach(() => vi.useRealTimers());

  it('carga la lista y el conteo por tablón al iniciar', async () => {
    await iniciar();
    expect(store.items()).toEqual(LISTA_DEMO);
    expect(store.tablas()).toEqual(TABLAS_DEMO);
    expect(store.totalGeneral()).toBe(9);
    expect(store.error()).toBe(false);
    expect(store.hayFiltros()).toBe(false);
    expect(api.listar).toHaveBeenCalledWith({});
  });

  it('un fallo de carga deja el error y «reintentar» vuelve a pedir', async () => {
    api.listar.mockRejectedValueOnce(new Error('red'));
    await iniciar();
    expect(store.error()).toBe(true);
    store.reintentar();
    await esperar();
    expect(store.error()).toBe(false);
    expect(store.items()).toEqual(LISTA_DEMO);
  });

  it('cambiar el tablón pide la lista con ese tablón', async () => {
    await iniciar();
    api.listar.mockResolvedValue(respuestaLista([C_MORA]));
    store.cambiarTabla('CMF');
    await vi.waitFor(() => {
      TestBed.tick();
      expect(api.listar).toHaveBeenLastCalledWith({ tabla: 'CMF' });
      expect(store.items()).toEqual([C_MORA]);
    });
    expect(store.hayFiltros()).toBe(true);
  });

  it('el uso se envía solo si no es «all», cuenta como filtro y se limpia', async () => {
    await iniciar();
    expect(store.uso()).toBe('all');
    api.listar.mockResolvedValue(respuestaLista([C_CUOTAS]));
    store.cambiarUso('restriccion');
    await vi.waitFor(() => {
      TestBed.tick();
      expect(api.listar).toHaveBeenLastCalledWith({ uso: 'restriccion' });
      expect(store.items()).toEqual([C_CUOTAS]);
    });
    expect(store.hayFiltros()).toBe(true);
    store.limpiarFiltros();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(api.listar).toHaveBeenLastCalledWith({});
    });
    expect(store.uso()).toBe('all');
    expect(store.hayFiltros()).toBe(false);
  });

  it('la búsqueda espera a que se deje de escribir y se envía recortada', async () => {
    await iniciar();
    vi.useFakeTimers();
    store.buscar('mo');
    store.buscar('  mora ');
    vi.advanceTimersByTime(ESPERA_BUSQUEDA_MS - 10);
    TestBed.tick();
    expect(api.listar).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20);
    TestBed.tick();
    expect(api.listar).toHaveBeenCalledTimes(2);
    expect(api.listar).toHaveBeenLastCalledWith({ q: 'mora' });
  });

  it('limpiar filtros restablece búsqueda y tablón', async () => {
    await iniciar();
    store.cambiarTabla('CMF');
    await esperar();
    store.limpiarFiltros();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(api.listar).toHaveBeenLastCalledWith({});
    });
    expect(store.tabla()).toBe('all');
    expect(store.busqueda()).toBe('');
  });

  it('una respuesta que llega tarde se descarta', async () => {
    let resolver!: (r: ReturnType<typeof respuestaLista>) => void;
    api.listar.mockReturnValueOnce(new Promise((r) => (resolver = r)));
    store = TestBed.runInInjectionContext(() => new VariablesStore());
    TestBed.tick();
    api.listar.mockResolvedValue(respuestaLista([C_MORA]));
    store.cambiarTabla('CMF');
    await esperar();
    resolver(respuestaLista());
    await Promise.resolve();
    expect(store.items()).toEqual([C_MORA]);
  });
});

import { TestBed } from '@angular/core/testing';
import { ErrorVariables, VariablesApi } from './variables.api';
import { ESPERA_BUSQUEDA_MS, VariablesStore } from './variables.store';
import { LISTA_DEMO, LOTE_ID, V_CUOTAS, V_MORA, V_RENTA, respuestaLista, variableDemo } from './variables.testing';

describe('VariablesStore', () => {
  const api = { listar: vi.fn(), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() };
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
  const errorHttp = (status: number, cuerpo: unknown) => new ErrorVariables(status, cuerpo);

  beforeEach(() => {
    vi.resetAllMocks();
    api.listar.mockResolvedValue(respuestaLista());
    TestBed.configureTestingModule({ providers: [{ provide: VariablesApi, useValue: api }] });
  });
  afterEach(() => vi.useRealTimers());

  it('carga la lista al iniciar', async () => {
    await iniciar();
    expect(store.items()).toEqual(LISTA_DEMO);
    expect(store.error()).toBe(false);
    expect(api.listar).toHaveBeenCalledWith({});
  });

  it('un fallo de carga deja el error y «reintentar» vuelve a pedir', async () => {
    api.listar.mockRejectedValueOnce(new Error('red'));
    await iniciar();
    expect(store.error()).toBe(true);
    store.reintentar();
    await esperar();
    expect(store.error()).toBe(false);
    expect(store.items()).toHaveLength(3);
  });

  it('el filtro por diccionario vuelve a pedir la lista con ese diccionario', async () => {
    await iniciar();
    api.listar.mockResolvedValue(respuestaLista([V_MORA]));
    store.cambiarDiccionario('CMF');
    await esperar();
    expect(api.listar).toHaveBeenLastCalledWith({ diccionario: 'CMF' });
    expect(store.items()).toEqual([V_MORA]);
    expect(store.hayFiltros()).toBe(true);
  });

  it('la búsqueda espera a que se deje de escribir (debounce) y recorta el texto', async () => {
    await iniciar();
    vi.useFakeTimers();
    store.buscar('mo');
    vi.advanceTimersByTime(ESPERA_BUSQUEDA_MS - 50);
    store.buscar('  mora ');
    vi.advanceTimersByTime(ESPERA_BUSQUEDA_MS - 50);
    TestBed.tick();
    expect(api.listar).toHaveBeenCalledTimes(1); // solo la carga inicial
    vi.advanceTimersByTime(60);
    TestBed.tick();
    expect(api.listar).toHaveBeenCalledTimes(2);
    expect(api.listar).toHaveBeenLastCalledWith({ q: 'mora' });
    expect(store.busqueda()).toBe('  mora ');
  });

  it('limpiarFiltros restablece búsqueda y diccionario', async () => {
    await iniciar();
    store.cambiarDiccionario('CMF');
    await esperar();
    store.limpiarFiltros();
    await esperar();
    expect(store.hayFiltros()).toBe(false);
    expect(store.busqueda()).toBe('');
    expect(api.listar).toHaveBeenLastCalledWith({});
  });

  it('una respuesta tardía de una consulta anterior se descarta', async () => {
    await iniciar();
    let soltarVieja!: (r: ReturnType<typeof respuestaLista>) => void;
    api.listar.mockImplementationOnce(() => new Promise((resolve) => (soltarVieja = resolve)));
    store.cambiarDiccionario('BANCO');
    TestBed.tick();
    api.listar.mockResolvedValueOnce(respuestaLista([V_RENTA]));
    store.cambiarDiccionario('RENTA');
    await esperar();
    soltarVieja(respuestaLista([V_CUOTAS]));
    await Promise.resolve();
    expect(store.items()).toEqual([V_RENTA]);
  });

  describe('crear', () => {
    const datos = {
      codigo: 'BCO_NUEVA',
      nombre: 'Nueva',
      diccionario: 'BANCO',
      tipo: 'literal',
      descripcion: '',
      activa: true,
    } as const;

    it('guarda y recarga la lista', async () => {
      await iniciar();
      const nueva = variableDemo('n1', { codigo: 'BCO_NUEVA' });
      api.crear.mockResolvedValue({ variable: nueva, loteId: LOTE_ID });
      api.listar.mockResolvedValue(respuestaLista([...LISTA_DEMO, nueva]));
      expect(await store.crear(datos)).toEqual({ tipo: 'ok', variable: nueva });
      await vi.waitFor(() => expect(store.items()).toHaveLength(4));
    });

    it('código duplicado (400): devuelve el error del campo y no recarga', async () => {
      await iniciar();
      api.crear.mockRejectedValue(
        errorHttp(400, {
          code: 'VALIDACION',
          errores: [{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }],
        }),
      );
      expect(await store.crear(datos)).toEqual({
        tipo: 'validacion',
        errores: { codigo: 'Ya existe una variable con ese código' },
        general: null,
      });
      expect(api.listar).toHaveBeenCalledTimes(1);
    });

    it('un error de validación sin campo conocido queda como mensaje general; 403 y fallos de red', async () => {
      await iniciar();
      api.crear.mockRejectedValueOnce(
        errorHttp(400, { code: 'VALIDACION', errores: [{ ruta: 'cuerpo', mensaje: 'Cuerpo inválido' }] }),
      );
      expect(await store.crear(datos)).toEqual({ tipo: 'validacion', errores: {}, general: 'Cuerpo inválido' });
      api.crear.mockRejectedValueOnce(errorHttp(403, { code: 'SIN_PERMISO' }));
      expect(await store.crear(datos)).toEqual({ tipo: 'sinPermiso' });
      api.crear.mockRejectedValueOnce(new Error('red'));
      expect(await store.crear(datos)).toEqual({ tipo: 'error' });
    });
  });

  describe('editar', () => {
    it('envía la versión leída y los campos que cambian, y deja la ficha nueva', async () => {
      await iniciar();
      const nueva = { ...V_CUOTAS, nombre: 'Otro nombre', version: 2 };
      api.editar.mockResolvedValue({ variable: nueva, loteId: LOTE_ID });
      api.listar.mockResolvedValue(respuestaLista([nueva, V_MORA, V_RENTA]));
      expect(await store.editar(V_CUOTAS, { nombre: 'Otro nombre' })).toEqual({ tipo: 'ok', variable: nueva });
      expect(api.editar).toHaveBeenCalledWith('a1', { version: 1, nombre: 'Otro nombre' });
      await vi.waitFor(() => expect(store.items()[0]?.nombre).toBe('Otro nombre'));
    });

    it('409: no guarda y la ficha de la lista pasa a ser la del servidor', async () => {
      await iniciar();
      const delServidor = { ...V_CUOTAS, nombre: 'Cambiada por otro', version: 5 };
      api.editar.mockRejectedValue(errorHttp(409, { code: 'CONFLICTO', servidor: delServidor }));
      expect(await store.editar(V_CUOTAS, { nombre: 'Mío' })).toEqual({ tipo: 'conflicto', servidor: delServidor });
      expect(store.items()[0]).toEqual(delServidor);
    });

    it('409 con servidor null: otro administrador la eliminó y sale de la lista', async () => {
      await iniciar();
      api.editar.mockRejectedValue(errorHttp(409, { code: 'CONFLICTO', servidor: null }));
      expect(await store.editar(V_CUOTAS, { nombre: 'Mío' })).toEqual({ tipo: 'conflicto', servidor: null });
      expect(store.items().map((v) => v.id)).toEqual(['b2', 'c3']);
    });

    it('404: la ficha nunca existió y sale de la lista', async () => {
      await iniciar();
      api.editar.mockRejectedValue(errorHttp(404, { code: 'NO_ENCONTRADO' }));
      expect(await store.editar(V_CUOTAS, { nombre: 'Mío' })).toEqual({ tipo: 'noEncontrada' });
      expect(store.items()).toHaveLength(2);
    });
  });

  describe('alternarActiva', () => {
    it('cambia el switch al instante, bloquea la fila mientras guarda y deja la ficha del servidor', async () => {
      await iniciar();
      let resolver!: (r: unknown) => void;
      api.editar.mockImplementation(() => new Promise((resolve) => (resolver = resolve)));
      const promesa = store.alternarActiva(V_CUOTAS, false);
      expect(store.items()[0]?.activa).toBe(false);
      expect(store.guardando().has('a1')).toBe(true);
      expect(api.editar).toHaveBeenCalledWith('a1', { version: 1, activa: false });
      const guardada = { ...V_CUOTAS, activa: false, version: 2 };
      resolver({ variable: guardada, loteId: LOTE_ID });
      expect(await promesa).toEqual({ tipo: 'ok', variable: guardada });
      expect(store.items()[0]).toEqual(guardada);
      expect(store.guardando().has('a1')).toBe(false);
    });

    it('si falla, el switch vuelve a su valor', async () => {
      await iniciar();
      api.editar.mockRejectedValue(new Error('red'));
      expect(await store.alternarActiva(V_CUOTAS, false)).toEqual({ tipo: 'error' });
      expect(store.items()[0]).toEqual(V_CUOTAS);
      expect(store.guardando().size).toBe(0);
    });

    it('si falla, la fila cambia de clave para volver a dibujar el switch; si sale bien, no', async () => {
      await iniciar();
      const clave = () => store.filas()[0]?.clave;
      const inicial = clave();
      api.editar.mockResolvedValueOnce({ variable: { ...V_CUOTAS, activa: false, version: 2 }, loteId: LOTE_ID });
      await store.alternarActiva(V_CUOTAS, false);
      expect(clave()).toBe(inicial);
      api.editar.mockRejectedValueOnce(new Error('red'));
      await store.alternarActiva({ ...V_CUOTAS, activa: false, version: 2 }, true);
      expect(clave()).not.toBe(inicial);
    });

    it('409: queda la versión del servidor', async () => {
      await iniciar();
      const delServidor = { ...V_CUOTAS, activa: false, nombre: 'Cambiada', version: 4 };
      api.editar.mockRejectedValue(errorHttp(409, { code: 'CONFLICTO', servidor: delServidor }));
      expect((await store.alternarActiva(V_CUOTAS, false)).tipo).toBe('conflicto');
      expect(store.items()[0]).toEqual(delServidor);
    });
  });

  describe('eliminar', () => {
    it('envía la versión y quita la ficha de la lista', async () => {
      await iniciar();
      api.eliminar.mockResolvedValue({ id: 'b2', loteId: LOTE_ID });
      expect(await store.eliminar(V_MORA)).toEqual({ tipo: 'ok', variable: null });
      expect(api.eliminar).toHaveBeenCalledWith('b2', 3);
      expect(store.items().map((v) => v.id)).toEqual(['a1', 'c3']);
    });

    it('409: la ficha cambió y sigue en la lista con la versión del servidor', async () => {
      await iniciar();
      const delServidor = { ...V_MORA, nombre: 'Cambiada', version: 4 };
      api.eliminar.mockRejectedValue(errorHttp(409, { code: 'CONFLICTO', servidor: delServidor }));
      expect(await store.eliminar(V_MORA)).toEqual({ tipo: 'conflicto', servidor: delServidor });
      expect(store.items()).toHaveLength(3);
      expect(store.items()[1]).toEqual(delServidor);
    });
  });
});

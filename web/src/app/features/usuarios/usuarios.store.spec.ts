import { TestBed } from '@angular/core/testing';
import { ErrorUsuarios, UsuariosApi } from './usuarios.api';
import { UsuariosStore } from './usuarios.store';
import { LISTA_DEMO, LOTE_ID, U_CARLA, U_LUIS, U_PEDRO, respuestaLista, usuarioDemo } from './usuarios.testing';

describe('UsuariosStore', () => {
  const api = { listar: vi.fn(), crear: vi.fn(), editar: vi.fn() };
  let store: UsuariosStore;

  async function iniciar() {
    store = TestBed.runInInjectionContext(() => new UsuariosStore());
    await esperar();
  }
  async function esperar() {
    await vi.waitFor(() => expect(store.cargando()).toBe(false));
  }
  const errorHttp = (status: number, cuerpo: unknown) => new ErrorUsuarios(status, cuerpo);
  const datos = { correo: 'nuevo@demo.local', nombre: 'Nuevo', rol: 'Editor', activo: true } as const;

  beforeEach(() => {
    vi.resetAllMocks();
    api.listar.mockResolvedValue(respuestaLista());
    TestBed.configureTestingModule({ providers: [{ provide: UsuariosApi, useValue: api }] });
  });

  it('carga la lista al iniciar', async () => {
    await iniciar();
    expect(store.items()).toEqual(LISTA_DEMO);
    expect(store.error()).toBe(false);
  });

  it('un fallo de carga deja el error y «reintentar» vuelve a pedir', async () => {
    api.listar.mockRejectedValueOnce(new Error('red'));
    await iniciar();
    expect(store.error()).toBe(true);
    store.reintentar();
    await vi.waitFor(() => expect(store.error()).toBe(false));
    expect(store.items()).toHaveLength(3);
  });

  it('la búsqueda filtra en el cliente por nombre o correo, sin tildes ni mayúsculas', async () => {
    await iniciar();
    store.buscar('  MUÑOZ ');
    expect(store.filtrados()).toEqual([U_CARLA]);
    store.buscar('munoz');
    expect(store.filtrados()).toEqual([U_CARLA]);
    store.buscar('pedro.soto@');
    expect(store.filtrados()).toEqual([U_PEDRO]);
    expect(store.hayFiltros()).toBe(true);
    store.buscar('zzz');
    expect(store.filtrados()).toEqual([]);
    store.limpiarBusqueda();
    expect(store.filtrados()).toEqual(LISTA_DEMO);
    expect(store.hayFiltros()).toBe(false);
    expect(api.listar).toHaveBeenCalledTimes(1);
  });

  describe('crear', () => {
    it('guarda y recarga la lista', async () => {
      await iniciar();
      const nuevo = usuarioDemo('n1', { correo: datos.correo });
      api.crear.mockResolvedValue({ usuario: nuevo, loteId: LOTE_ID });
      api.listar.mockResolvedValue(respuestaLista([...LISTA_DEMO, nuevo]));
      expect(await store.crear(datos)).toEqual({ tipo: 'ok', usuario: nuevo });
      await vi.waitFor(() => expect(store.items()).toHaveLength(4));
    });

    it('correo duplicado (409): resultado propio y no recarga', async () => {
      await iniciar();
      api.crear.mockRejectedValue(errorHttp(409, { code: 'CORREO_DUPLICADO', message: 'x' }));
      expect(await store.crear(datos)).toEqual({ tipo: 'correoDuplicado' });
      expect(api.listar).toHaveBeenCalledTimes(1);
    });

    it('validación (400): separa errores por campo y generales', async () => {
      await iniciar();
      api.crear.mockRejectedValue(
        errorHttp(400, {
          code: 'VALIDACION',
          errores: [
            { ruta: 'correo', mensaje: 'El correo no es válido' },
            { ruta: '', mensaje: 'Algo general' },
          ],
        }),
      );
      expect(await store.crear(datos)).toEqual({
        tipo: 'validacion',
        errores: { correo: 'El correo no es válido' },
        general: 'Algo general',
      });
    });
  });

  describe('editar', () => {
    it('envía la versión leída y recarga', async () => {
      await iniciar();
      api.editar.mockResolvedValue({ usuario: { ...U_PEDRO, rol: 'Lector', version: 3 }, loteId: LOTE_ID });
      const r = await store.editar(U_PEDRO, { rol: 'Lector' });
      expect(r.tipo).toBe('ok');
      expect(api.editar).toHaveBeenCalledWith('pedro', { version: 2, rol: 'Lector' });
      await vi.waitFor(() => expect(api.listar).toHaveBeenCalledTimes(2));
    });

    it('409 por versión: recarga la lista con lo del servidor', async () => {
      await iniciar();
      api.editar.mockRejectedValue(errorHttp(409, { code: 'CONFLICTO', servidor: { ...U_PEDRO, version: 5 } }));
      api.listar.mockResolvedValue(respuestaLista([U_CARLA, U_LUIS, { ...U_PEDRO, version: 5 }]));
      expect(await store.editar(U_PEDRO, { nombre: 'X' })).toEqual({ tipo: 'conflicto' });
      await vi.waitFor(() => expect(store.items().find((u) => u.id === 'pedro')?.version).toBe(5));
    });

    it('último Admin (409), 403, 404 y errores de red', async () => {
      await iniciar();
      api.editar.mockRejectedValueOnce(errorHttp(409, { code: 'ULTIMO_ADMIN', message: 'x' }));
      expect(await store.editar(U_LUIS, { activo: false })).toEqual({ tipo: 'ultimoAdmin' });
      api.editar.mockRejectedValueOnce(errorHttp(403, { code: 'PROHIBIDO' }));
      expect(await store.editar(U_LUIS, { activo: false })).toEqual({ tipo: 'sinPermiso' });
      api.editar.mockRejectedValueOnce(errorHttp(404, { code: 'NO_ENCONTRADO' }));
      expect(await store.editar(U_LUIS, { activo: false })).toEqual({ tipo: 'noEncontrado' });
      api.editar.mockRejectedValueOnce(new Error('red'));
      expect(await store.editar(U_LUIS, { activo: false })).toEqual({ tipo: 'error' });
    });
  });
});

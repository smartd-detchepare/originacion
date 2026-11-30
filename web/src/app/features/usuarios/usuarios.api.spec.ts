import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ErrorUsuarios, UsuariosApi } from './usuarios.api';
import { LOTE_ID, U_PEDRO, respuestaLista, usuarioDemo } from './usuarios.testing';

describe('UsuariosApi', () => {
  let api: UsuariosApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(UsuariosApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  async function peticion(metodo: string, url: string) {
    let req!: ReturnType<HttpTestingController['expectOne']>;
    await vi.waitFor(() => {
      req = http.expectOne((r) => r.method === metodo && r.url === url);
    });
    return req;
  }

  it('listar: GET y valida la respuesta (una fuera del contrato falla)', async () => {
    const p1 = api.listar();
    (await peticion('GET', '/api/v1/usuarios')).flush(respuestaLista([U_PEDRO]));
    expect((await p1).items).toEqual([U_PEDRO]);

    const p2 = api.listar();
    (await peticion('GET', '/api/v1/usuarios')).flush({ items: [{ id: 'x' }], total: 1 });
    await expect(p2).rejects.toThrow();
  });

  it('crear: valida el cuerpo (correo inválido no llega a la red) y normaliza el correo', async () => {
    await expect(api.crear({ correo: 'sin-arroba', nombre: 'X', rol: 'Editor', activo: true })).rejects.toThrow();
    const promesa = api.crear({ correo: ' Nuevo@Demo.local ', nombre: 'Nuevo', rol: 'Lector', activo: true });
    const req = await peticion('POST', '/api/v1/usuarios');
    expect(req.request.body).toEqual({ correo: 'nuevo@demo.local', nombre: 'Nuevo', rol: 'Lector', activo: true });
    req.flush(
      { usuario: usuarioDemo('n1', { correo: 'nuevo@demo.local' }), loteId: LOTE_ID },
      { status: 201, statusText: 'Created' },
    );
    expect((await promesa).usuario.correo).toBe('nuevo@demo.local');
  });

  it('editar: PATCH con la versión y solo los campos que cambian; sin campos falla', async () => {
    const promesa = api.editar('pedro', { version: 2, activo: false });
    const req = await peticion('PATCH', '/api/v1/usuarios/pedro');
    expect(req.request.body).toEqual({ version: 2, activo: false });
    req.flush({ usuario: { ...U_PEDRO, activo: false, version: 3 }, loteId: LOTE_ID });
    expect((await promesa).usuario.version).toBe(3);
    await expect(api.editar('pedro', { version: 2 })).rejects.toThrow();
  });

  it('409 por versión: ErrorUsuarios con el usuario del servidor', async () => {
    const promesa = api.editar('pedro', { version: 1, nombre: 'Otro' });
    (await peticion('PATCH', '/api/v1/usuarios/pedro')).flush(
      { code: 'CONFLICTO', message: 'cambió', servidor: U_PEDRO },
      { status: 409, statusText: 'Conflict' },
    );
    const e = (await promesa.catch((x: unknown) => x)) as ErrorUsuarios;
    expect(e).toBeInstanceOf(ErrorUsuarios);
    expect(e.conflicto()?.servidor).toEqual(U_PEDRO);
    expect(e.correoDuplicado).toBe(false);
  });

  it('409 CORREO_DUPLICADO y ULTIMO_ADMIN se distinguen por su código', async () => {
    const p1 = api.crear({ correo: 'a@demo.local', nombre: 'A', rol: 'Editor', activo: true });
    (await peticion('POST', '/api/v1/usuarios')).flush(
      { code: 'CORREO_DUPLICADO', message: 'x' },
      { status: 409, statusText: 'Conflict' },
    );
    const e1 = (await p1.catch((x: unknown) => x)) as ErrorUsuarios;
    expect(e1.correoDuplicado).toBe(true);
    expect(e1.conflicto()).toBeNull();

    const p2 = api.editar('luis', { version: 1, activo: false });
    (await peticion('PATCH', '/api/v1/usuarios/luis')).flush(
      { code: 'ULTIMO_ADMIN', message: 'x' },
      { status: 409, statusText: 'Conflict' },
    );
    expect(((await p2.catch((x: unknown) => x)) as ErrorUsuarios).ultimoAdmin).toBe(true);
  });

  it('403 y 404 quedan marcados', async () => {
    const p1 = api.listar();
    (await peticion('GET', '/api/v1/usuarios')).flush({ code: 'PROHIBIDO' }, { status: 403, statusText: 'Forbidden' });
    expect(((await p1.catch((x: unknown) => x)) as ErrorUsuarios).sinPermiso).toBe(true);
    const p2 = api.editar('zzz', { version: 1, activo: true });
    (await peticion('PATCH', '/api/v1/usuarios/zzz')).flush(
      { code: 'NO_ENCONTRADO' },
      { status: 404, statusText: 'NF' },
    );
    expect(((await p2.catch((x: unknown) => x)) as ErrorUsuarios).noEncontrado).toBe(true);
  });

  it('un fallo de red se propaga tal cual', async () => {
    const promesa = api.listar();
    (await peticion('GET', '/api/v1/usuarios')).error(new ProgressEvent('error'));
    const e = await promesa.catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(ErrorUsuarios);
  });
});

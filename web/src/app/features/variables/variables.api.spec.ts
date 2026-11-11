import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ErrorVariables, VariablesApi } from './variables.api';
import { LOTE_ID, V_MORA, respuestaLista, variableDemo } from './variables.testing';

describe('VariablesApi', () => {
  let api: VariablesApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(VariablesApi);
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

  it('listar: envía solo los filtros con valor, con la búsqueda recortada, y valida la respuesta', async () => {
    const promesa = api.listar({ diccionario: 'CMF', q: '  mora  ' });
    const req = await peticion('GET', '/api/v1/variables');
    expect(req.request.params.get('diccionario')).toBe('CMF');
    expect(req.request.params.get('q')).toBe('mora');
    req.flush(respuestaLista([V_MORA]));
    expect((await promesa).items).toEqual([V_MORA]);
  });

  it('listar: sin filtros no manda parámetros y una respuesta fuera del contrato falla', async () => {
    const promesa = api.listar({ q: '' });
    const req = await peticion('GET', '/api/v1/variables');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ items: [{ id: 'x' }], total: 1 });
    await expect(promesa).rejects.toThrow();
  });

  it('crear: valida el cuerpo antes de enviarlo (código inválido no llega a la red) y devuelve la ficha', async () => {
    await expect(
      api.crear({
        codigo: 'con espacio',
        nombre: 'X',
        diccionario: 'BANCO',
        tipo: 'literal',
        descripcion: '',
        activa: true,
      }),
    ).rejects.toThrow();
    const promesa = api.crear({
      codigo: ' BCO_X ',
      nombre: 'X',
      diccionario: 'BANCO',
      tipo: 'literal',
      descripcion: '',
      activa: true,
    });
    const req = await peticion('POST', '/api/v1/variables');
    expect(req.request.body).toMatchObject({ codigo: 'BCO_X', activa: true });
    req.flush(
      { variable: variableDemo('n1', { codigo: 'BCO_X' }), loteId: LOTE_ID },
      { status: 201, statusText: 'Created' },
    );
    expect((await promesa).variable.codigo).toBe('BCO_X');
  });

  it('editar: PATCH con la versión y solo los campos que cambian', async () => {
    const promesa = api.editar('a1', { version: 1, activa: false });
    const req = await peticion('PATCH', '/api/v1/variables/a1');
    expect(req.request.body).toEqual({ version: 1, activa: false });
    req.flush({ variable: variableDemo('a1', { activa: false, version: 2 }), loteId: LOTE_ID });
    expect((await promesa).variable.version).toBe(2);
    await expect(api.editar('a1', { version: 1 })).rejects.toThrow(); // sin ningún campo
  });

  it('eliminar: DELETE con ?version=N', async () => {
    const promesa = api.eliminar('a1', 4);
    const req = await peticion('DELETE', '/api/v1/variables/a1');
    expect(req.request.params.get('version')).toBe('4');
    req.flush({ id: 'a1', loteId: LOTE_ID });
    expect((await promesa).id).toBe('a1');
  });

  it('409: ErrorVariables con la ficha del servidor (o null si la eliminaron)', async () => {
    const p1 = api.editar('a1', { version: 1, nombre: 'Otro' });
    (await peticion('PATCH', '/api/v1/variables/a1')).flush(
      { code: 'CONFLICTO', message: 'cambió', servidor: V_MORA },
      { status: 409, statusText: 'Conflict' },
    );
    const e1 = await p1.catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(ErrorVariables);
    expect((e1 as ErrorVariables).conflicto()?.servidor).toEqual(V_MORA);

    const p2 = api.eliminar('a1', 1);
    (await peticion('DELETE', '/api/v1/variables/a1')).flush(
      { code: 'CONFLICTO', servidor: null },
      { status: 409, statusText: 'Conflict' },
    );
    const e2 = (await p2.catch((e: unknown) => e)) as ErrorVariables;
    expect(e2.conflicto()).toMatchObject({ servidor: null });
  });

  it('400 VALIDACION, 403 y 404 se distinguen por su estado y cuerpo', async () => {
    const dato = {
      codigo: 'BCO_X',
      nombre: 'X',
      diccionario: 'BANCO',
      tipo: 'literal',
      descripcion: '',
      activa: true,
    } as const;
    const p1 = api.crear(dato);
    (await peticion('POST', '/api/v1/variables')).flush(
      { code: 'VALIDACION', errores: [{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }] },
      { status: 400, statusText: 'Bad Request' },
    );
    const e1 = (await p1.catch((e: unknown) => e)) as ErrorVariables;
    expect(e1.validacion()?.errores).toEqual([{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }]);
    expect(e1.conflicto()).toBeNull();

    const p2 = api.crear(dato);
    (await peticion('POST', '/api/v1/variables')).flush(
      { code: 'SIN_PERMISO' },
      { status: 403, statusText: 'Forbidden' },
    );
    expect(((await p2.catch((e: unknown) => e)) as ErrorVariables).sinPermiso).toBe(true);

    const p3 = api.eliminar('zz', 1);
    (await peticion('DELETE', '/api/v1/variables/zz')).flush(
      { code: 'NO_ENCONTRADO' },
      { status: 404, statusText: 'Not Found' },
    );
    expect(((await p3.catch((e: unknown) => e)) as ErrorVariables).noEncontrada).toBe(true);
  });

  it('un error de red (sin respuesta) se propaga tal cual', async () => {
    const promesa = api.listar();
    (await peticion('GET', '/api/v1/variables')).error(new ProgressEvent('error'));
    const e = await promesa.catch((err: unknown) => err);
    expect(e).not.toBeInstanceOf(ErrorVariables);
    expect(e).toBeDefined();
  });
});

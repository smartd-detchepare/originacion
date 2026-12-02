import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { VariablesApi } from './variables.api';
import { C_MORA, respuestaLista } from './variables.testing';

describe('VariablesApi', () => {
  let api: VariablesApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(VariablesApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  async function peticion() {
    let req!: ReturnType<HttpTestingController['expectOne']>;
    await vi.waitFor(() => {
      req = http.expectOne((r) => r.method === 'GET' && r.url === '/api/v1/variables');
    });
    return req;
  }

  it('listar: envía solo los filtros con valor, con la búsqueda recortada, y valida la respuesta', async () => {
    const promesa = api.listar({ tabla: 'CMF', q: '  mora  ' });
    const req = await peticion();
    expect(req.request.params.get('tabla')).toBe('CMF');
    expect(req.request.params.get('q')).toBe('mora');
    req.flush(respuestaLista([C_MORA]));
    expect((await promesa).items).toEqual([C_MORA]);
  });

  it('listar: envía uso cuando lo hay y rechaza un valor fuera del contrato', async () => {
    const promesa = api.listar({ uso: 'sin' });
    const req = await peticion();
    expect(req.request.params.get('uso')).toBe('sin');
    req.flush(respuestaLista([C_MORA]));
    await promesa;
    await expect(api.listar({ uso: 'all' as never })).rejects.toThrow();
  });

  it('listar: sin filtros no manda parámetros y una respuesta fuera del contrato falla', async () => {
    const promesa = api.listar({ q: '' });
    const req = await peticion();
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ items: [{ id: 'x' }], total: 1 });
    await expect(promesa).rejects.toThrow();
  });

  it('listar: un tablón con caracteres inválidos no llega a la red', async () => {
    await expect(api.listar({ tabla: 'CMF; DROP' })).rejects.toThrow();
  });
});

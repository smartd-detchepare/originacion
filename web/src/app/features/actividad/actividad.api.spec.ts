import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActividadApi, TAMANO_PAGINA_MAX } from './actividad.api';
import { eventoDemo, paginaDemo, resumenDemo } from './actividad.testing';

describe('ActividadApi', () => {
  let api: ActividadApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ActividadApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  async function peticion(url: string, pagina?: string) {
    let req!: ReturnType<HttpTestingController['expectOne']>;
    await vi.waitFor(() => {
      req = http.expectOne((r) => r.url === url && (pagina === undefined || r.params.get('pagina') === pagina));
    });
    return req;
  }

  it('resumen: pide el período y valida la respuesta', async () => {
    const promesa = api.resumen('2026-07-09', '2026-07-15');
    const req = await peticion('/api/v1/actividad/resumen');
    expect(req.request.params.get('desde')).toBe('2026-07-09');
    expect(req.request.params.get('hasta')).toBe('2026-07-15');
    req.flush(resumenDemo('2026-07-09', '2026-07-15'));
    expect((await promesa).kpis.cambios.valor).toBe(8);
  });

  it('resumen: un período inválido no llega a la red y una respuesta que no cumple el esquema falla', async () => {
    await expect(api.resumen('2026-07-15', '2026-07-09')).rejects.toThrow();
    await expect(api.resumen('2025-01-01', '2026-07-15')).rejects.toThrow(); // más de 366 días
    const promesa = api.resumen('2026-07-09', '2026-07-15');
    (await peticion('/api/v1/actividad/resumen')).flush({ desde: '2026-07-09' });
    await expect(promesa).rejects.toThrow();
  });

  it('listar: envía solo los filtros con valor, con la búsqueda recortada', async () => {
    const promesa = api.listar({
      desde: '2026-07-09',
      hasta: '2026-07-15',
      tipo: 'cambio',
      usuario: 'Ana Rojas',
      q: '  cast  ',
      pagina: 2,
      tamano: 15,
    });
    const req = await peticion('/api/v1/actividad');
    const p = req.request.params;
    expect(Object.fromEntries(p.keys().map((k) => [k, p.get(k)]))).toEqual({
      desde: '2026-07-09',
      hasta: '2026-07-15',
      tipo: 'cambio',
      usuario: 'Ana Rojas',
      q: 'cast',
      pagina: '2',
      tamano: '15',
    });
    req.flush(paginaDemo([eventoDemo('a')], 16, 2));
    expect((await promesa).total).toBe(16);
  });

  it('listar: una búsqueda vacía no se envía', async () => {
    const promesa = api.listar({ q: '', pagina: 1, tamano: 15 });
    const req = await peticion('/api/v1/actividad');
    expect(req.request.params.has('q')).toBe(false);
    req.flush(paginaDemo([]));
    await promesa;
  });

  it('listarTodos: recorre las páginas de 200 hasta juntar el total y deduplica por id', async () => {
    const promesa = api.listarTodos({ tipo: 'sesion' });
    const p1 = await peticion('/api/v1/actividad', '1');
    expect(p1.request.params.get('tamano')).toBe(String(TAMANO_PAGINA_MAX));
    p1.flush(paginaDemo([eventoDemo('a'), eventoDemo('b')], 3, 1, TAMANO_PAGINA_MAX));
    (await peticion('/api/v1/actividad', '2')).flush(
      paginaDemo([eventoDemo('b'), eventoDemo('c')], 3, 2, TAMANO_PAGINA_MAX),
    );
    expect((await promesa).map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });
});

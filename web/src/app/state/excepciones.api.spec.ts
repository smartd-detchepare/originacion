import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { GuardarExcepciones } from '@originacion/contracts';
import {
  ErrorGuardarExcepciones,
  ExcepcionesApi,
  TAMANO_PAGINA,
  interpretarCuerpoErrorExcepciones,
} from './excepciones.api';
import { EX_A, EX_B, EX_C, RUT_NUEVO, respuestaGuardado } from './excepciones.testing';

const LOTE: GuardarExcepciones = {
  agregar: [{ rut: RUT_NUEVO, tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: null }],
  editar: [],
  quitar: [],
};

describe('ExcepcionesApi', () => {
  let api: ExcepcionesApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ExcepcionesApi);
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

  it('listarTodas: pide páginas del tamaño máximo hasta juntar el total', async () => {
    const promesa = api.listarTodas();
    const p1 = await peticion('/api/v1/excepciones', '1');
    expect(p1.request.params.get('tamano')).toBe(String(TAMANO_PAGINA));
    p1.flush({ items: [EX_A, EX_B], total: 3, pagina: 1, tamano: TAMANO_PAGINA });
    (await peticion('/api/v1/excepciones', '2')).flush({ items: [EX_C], total: 3, pagina: 2, tamano: TAMANO_PAGINA });
    expect((await promesa).map((e) => e.rut)).toEqual([EX_A.rut, EX_B.rut, EX_C.rut]);
  });

  it('listarTodas: si un alta concurrente repite una fila entre páginas, la deduplica por RUT', async () => {
    const promesa = api.listarTodas();
    (await peticion('/api/v1/excepciones', '1')).flush({ items: [EX_A, EX_B], total: 4, pagina: 1, tamano: 2 });
    (await peticion('/api/v1/excepciones', '2')).flush({ items: [EX_B, EX_C], total: 4, pagina: 2, tamano: 2 });
    (await peticion('/api/v1/excepciones', '3')).flush({ items: [], total: 4, pagina: 3, tamano: 2 });
    expect((await promesa).map((e) => e.rut)).toEqual([EX_A.rut, EX_B.rut, EX_C.rut]);
  });

  it('listarTodas: una página vacía o con el total completo termina el recorrido (lista vacía incluida)', async () => {
    const promesa = api.listarTodas();
    (await peticion('/api/v1/excepciones', '1')).flush({ items: [], total: 0, pagina: 1, tamano: TAMANO_PAGINA });
    expect(await promesa).toEqual([]);
  });

  it('listarTodas: una respuesta que no cumple el contrato falla', async () => {
    const promesa = api.listarTodas();
    promesa.catch(() => undefined);
    (await peticion('/api/v1/excepciones')).flush({ items: [{ rut: 'x' }], total: 1, pagina: 1, tamano: 25 });
    await expect(promesa).rejects.toThrow();
  });

  it('guardar: POST del lote y valida la respuesta', async () => {
    const promesa = api.guardar(LOTE);
    const req = await peticion('/api/v1/excepciones/cambios');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(LOTE);
    req.flush(respuestaGuardado([EX_A], [EX_B.rut]));
    expect(await promesa).toMatchObject({ quitados: [EX_B.rut] });
  });

  it('guardar: 409, 423, 400 y 403 llegan como ErrorGuardarExcepciones con el cuerpo tipado', async () => {
    const casos: [number, object, keyof ErrorGuardarExcepciones][] = [
      [409, { code: 'CONFLICTO', conflictos: [{ operacion: 'agregar', indice: 0, servidor: null }] }, 'esConflicto'],
      [423, { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-07-16T04:00:00-04:00' }, 'esBloqueo'],
      [400, { code: 'VALIDACION', errores: [{ ruta: 'agregar.0.rut', mensaje: 'RUT inválido' }] }, 'esValidacion'],
    ];
    for (const [status, cuerpo, metodo] of casos) {
      const promesa = api.guardar(LOTE);
      promesa.catch(() => undefined);
      (await peticion('/api/v1/excepciones/cambios')).flush(cuerpo, { status, statusText: 'x' });
      const error = (await promesa.catch((e: unknown) => e)) as ErrorGuardarExcepciones;
      expect(error).toBeInstanceOf(ErrorGuardarExcepciones);
      expect(error.status).toBe(status);
      expect((error[metodo] as () => boolean).call(error)).toBe(true);
    }
    const promesa = api.guardar(LOTE);
    promesa.catch(() => undefined);
    (await peticion('/api/v1/excepciones/cambios')).flush({ code: 'SIN_PERMISO' }, { status: 403, statusText: 'x' });
    expect(((await promesa.catch((e: unknown) => e)) as ErrorGuardarExcepciones).status).toBe(403);
  });
});

describe('interpretarCuerpoErrorExcepciones', () => {
  it('un cuerpo que no cumple el esquema de su code queda como error común; sin code, null', () => {
    expect(interpretarCuerpoErrorExcepciones({ code: 'CONFLICTO', conflictos: 'mal' })).toMatchObject({
      code: 'CONFLICTO',
    });
    expect(interpretarCuerpoErrorExcepciones({ message: 'sin code' })).toBeNull();
    expect(interpretarCuerpoErrorExcepciones('texto')).toBeNull();
  });
});

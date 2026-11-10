import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { GuardarCambios } from '@originacion/contracts';
import { ErrorGuardar, ConfiguracionApi, interpretarCuerpoError } from './configuracion.api';
import { respuestaDemo } from './configuracion.testing';

const LOTE: GuardarCambios = { cambios: [{ id: 'r_renta_min', version: 3, data: { on: true, value: 2500000 } }] };

describe('ConfiguracionApi', () => {
  let api: ConfiguracionApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ConfiguracionApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  /** Espera a que la llamada llegue al controlador (el interceptor de token es asíncrono). */
  async function peticion(url: string) {
    let req!: ReturnType<HttpTestingController['expectOne']>;
    await vi.waitFor(() => {
      req = http.expectOne((r) => r.url === url);
    });
    return req;
  }

  it('leer: GET /configuracion y valida con el esquema', async () => {
    const promesa = api.leer();
    (await peticion('/api/v1/configuracion')).flush(respuestaDemo());
    expect((await promesa).items).toHaveLength(7);
  });

  it('leer: una respuesta que no cumple el contrato falla', async () => {
    const promesa = api.leer();
    promesa.catch(() => undefined);
    (await peticion('/api/v1/configuracion')).flush({ items: [{ id: 'x' }], configVersion: 1, ahora: 'hoy' });
    await expect(promesa).rejects.toThrow();
  });

  it('cambios: GET con ?desde=', async () => {
    const promesa = api.cambios(12);
    const req = await peticion('/api/v1/configuracion/cambios');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('desde')).toBe('12');
    req.flush(respuestaDemo({ items: [], configVersion: 12 }));
    expect((await promesa).items).toEqual([]);
  });

  it('guardar: POST del lote y valida la respuesta', async () => {
    const promesa = api.guardar(LOTE);
    const req = await peticion('/api/v1/configuracion/cambios');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(LOTE);
    req.flush({ items: respuestaDemo().items, configVersion: 11, loteId: '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c11' });
    expect((await promesa).configVersion).toBe(11);
  });

  it('guardar: 409 llega como ErrorGuardar con el cuerpo de conflictos tipado', async () => {
    const promesa = api.guardar(LOTE);
    promesa.catch(() => undefined);
    const cuerpo = {
      code: 'CONFLICTO',
      conflictos: [
        {
          id: 'r_renta_min',
          servidor: {
            data: { on: true, value: 2800000 },
            version: 4,
            por: 'luis.perez@demo.local',
            porNombre: 'Luis Pérez',
            en: '2026-07-15T13:59:00.000Z',
          },
        },
      ],
    };
    (await peticion('/api/v1/configuracion/cambios')).flush(cuerpo, { status: 409, statusText: 'Conflict' });
    const error = await promesa.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorGuardar);
    const e = error as ErrorGuardar;
    expect(e.status).toBe(409);
    expect(e.esConflicto()).toBe(true);
    if (e.esConflicto()) {
      expect(e.cuerpo.conflictos[0]?.servidor.version).toBe(4);
    }
  });

  it('guardar: 423 y 400 llegan tipados', async () => {
    const bloqueo = { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-07-16T04:00:00.000-04:00' };
    const p1 = api.guardar(LOTE);
    p1.catch(() => undefined);
    (await peticion('/api/v1/configuracion/cambios')).flush(bloqueo, { status: 423, statusText: 'Locked' });
    const e1 = (await p1.catch((e: unknown) => e)) as ErrorGuardar;
    expect(e1.esBloqueo()).toBe(true);
    expect(e1.cuerpo).toMatchObject({ desde: 23, hasta: 4 });

    const p2 = api.guardar(LOTE);
    p2.catch(() => undefined);
    (await peticion('/api/v1/configuracion/cambios')).flush(
      { code: 'VALIDACION', errores: [{ ruta: 'cambios.0.data.value', mensaje: 'fuera de rango' }] },
      { status: 400, statusText: 'Bad Request' },
    );
    const e2 = (await p2.catch((e: unknown) => e)) as ErrorGuardar;
    expect(e2.esValidacion()).toBe(true);
    expect(e2.esConflicto()).toBe(false);
  });

  it('guardar: un error de red (status 0) no se envuelve', async () => {
    const promesa = api.guardar(LOTE);
    promesa.catch(() => undefined);
    (await peticion('/api/v1/configuracion/cambios')).error(new ProgressEvent('error'));
    const error = await promesa.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(error).not.toBeInstanceOf(ErrorGuardar);
  });

  describe('interpretarCuerpoError', () => {
    it('cuerpo con code conocido pero inválido se devuelve como error común; sin code, null', () => {
      expect(interpretarCuerpoError({ code: 'CONFLICTO', conflictos: [] })).toEqual({
        code: 'CONFLICTO',
        conflictos: [],
      });
      expect(interpretarCuerpoError({ code: 'SIN_PERMISO' })).toEqual({ code: 'SIN_PERMISO' });
      expect(interpretarCuerpoError('texto')).toBeNull();
      expect(interpretarCuerpoError({ message: 'x' })).toBeNull();
      expect(interpretarCuerpoError(null)).toBeNull();
    });
  });
});

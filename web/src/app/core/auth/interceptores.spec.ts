import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ToastService } from '../../shared/toast/toast.service';
import { AuthService } from './auth.service';
import { AuthFake, PROVIDERS_AUTH_FAKE } from './auth.testing';
import { MENSAJE_SIN_PERMISO, authInterceptor, errorInterceptor } from './interceptores';

@Component({ template: '' })
class Vacio {}

describe('interceptores de autenticación', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let auth: AuthFake;
  let router: Router;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login-dev', component: Vacio }]),
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
        ...PROVIDERS_AUTH_FAKE,
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthFake);
    router = TestBed.inject(Router);
    auth.tokenDePrueba = 'token-de-prueba';
    auth.destinoSinSesion = router.parseUrl('/login-dev');
  });

  afterEach(() => {
    vi.useRealTimers();
    ctrl.verify();
  });

  async function pedir(url: string) {
    const resultado = firstValueFrom(http.get(url));
    // Evita el rechazo sin manejar si la petición termina en error.
    resultado.catch(() => undefined);
    let req: ReturnType<HttpTestingController['expectOne']> | undefined;
    await vi.waitFor(() => {
      req = ctrl.expectOne(url);
    });
    if (!req) {
      throw new Error('Sin petición');
    }
    return { req, resultado };
  }

  describe('authInterceptor', () => {
    it('agrega Authorization: Bearer a las llamadas a /api/', async () => {
      const { req, resultado } = await pedir('/api/v1/me');
      expect(req.request.headers.get('Authorization')).toBe('Bearer token-de-prueba');
      req.flush({});
      await resultado;
    });

    it.each(['/config.json', 'https://otro.example.com/api/v1/me', '/assets/logo.svg'])(
      'no agrega Authorization a %s',
      async (url) => {
        const { req, resultado } = await pedir(url);
        expect(req.request.headers.has('Authorization')).toBe(false);
        req.flush({});
        await resultado;
      },
    );

    it('sin token no agrega el encabezado', async () => {
      auth.tokenDePrueba = null;
      const { req, resultado } = await pedir('/api/v1/me');
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
      await resultado;
    });
  });

  describe('errorInterceptor', () => {
    it('401: limpia la sesión y vuelve al login', async () => {
      auth.fijarUsuario({ correo: 'a@b.cl', nombre: 'A B', iniciales: 'AB', rol: 'Editor' });
      const { req, resultado } = await pedir('/api/v1/configuracion');
      req.flush({}, { status: 401, statusText: 'Unauthorized' });
      await expect(resultado).rejects.toMatchObject({ status: 401 });
      await vi.waitFor(() => expect(router.url).toBe('/login-dev'));
      expect(auth.limpiezas).toBe(1);
      expect(auth.usuario()).toBeNull();
    });

    it('401 con login externo (Entra): limpia y no navega', async () => {
      auth.destinoSinSesion = false;
      const navegar = vi.spyOn(router, 'navigateByUrl');
      const { req, resultado } = await pedir('/api/v1/me');
      req.flush({}, { status: 401, statusText: 'Unauthorized' });
      await expect(resultado).rejects.toMatchObject({ status: 401 });
      expect(auth.limpiezas).toBe(1);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('403: muestra el aviso de falta de permiso y conserva la sesión', async () => {
      const { req, resultado } = await pedir('/api/v1/configuracion/cambios');
      req.flush({}, { status: 403, statusText: 'Forbidden' });
      await expect(resultado).rejects.toMatchObject({ status: 403 });
      expect(
        TestBed.inject(ToastService)
          .toasts()
          .map((t) => t.mensaje),
      ).toEqual([MENSAJE_SIN_PERMISO]);
      expect(auth.limpiezas).toBe(0);
    });

    it.each([409, 423, 400, 500])('%i pasa sin tocar (sin aviso ni cierre de sesión)', async (status) => {
      const { req, resultado } = await pedir('/api/v1/configuracion/cambios');
      req.flush({ codigo: 'x' }, { status, statusText: 'Error' });
      await expect(resultado).rejects.toMatchObject({ status });
      expect(TestBed.inject(ToastService).toasts()).toEqual([]);
      expect(auth.limpiezas).toBe(0);
    });

    it('un 401 fuera de /api/ no cierra la sesión', async () => {
      const { req, resultado } = await pedir('/config.json');
      req.flush({}, { status: 401, statusText: 'Unauthorized' });
      await expect(resultado).rejects.toMatchObject({ status: 401 });
      expect(auth.limpiezas).toBe(0);
    });
  });

  it('AuthService es el AuthFake de la prueba', () => {
    expect(TestBed.inject(AuthService)).toBe(auth);
  });
});

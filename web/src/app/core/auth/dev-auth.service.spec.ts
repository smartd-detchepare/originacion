import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Usuario } from '@originacion/contracts';
import { USUARIO_EDITOR, USUARIO_LECTOR, USUARIO_ADMIN } from './auth.testing';
import { AuthService } from './auth.service';
import { CLAVE_TOKEN_DEV, DevAuthService } from './dev-auth.service';
import { authInterceptor, errorInterceptor } from './interceptores';

// Token de mentira: tiene la forma de un JWT pero no es de ningún usuario ni firmado por la API.
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.firma-de-prueba';

describe('DevAuthService', () => {
  let http: HttpTestingController;
  let auth: DevAuthService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useExisting: DevAuthService },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(DevAuthService);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  const pedir = async (metodo: string, url: string) => {
    let coincide: ReturnType<HttpTestingController['expectOne']> | undefined;
    await vi.waitFor(() => {
      coincide = http.expectOne((r) => r.method === metodo && r.url === url);
    });
    if (!coincide) {
      throw new Error(`Sin petición ${metodo} ${url}`);
    }
    return coincide;
  };

  async function ingresar(usuario: Usuario, token = TOKEN): Promise<void> {
    const promesa = auth.iniciarSesion(usuario.correo);
    const dev = await pedir('POST', '/api/v1/dev/token');
    expect(dev.request.body).toEqual({ correo: usuario.correo });
    dev.flush({ token });
    const sesion = await pedir('POST', '/api/v1/sesion');
    expect(sesion.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    sesion.flush(null, { status: 204, statusText: 'No Content' });
    const me = await pedir('GET', '/api/v1/me');
    expect(me.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    me.flush(usuario);
    await promesa;
  }

  it.each([USUARIO_EDITOR, USUARIO_ADMIN, USUARIO_LECTOR])(
    'inicia sesión como $nombre ($rol): pide el token, registra el ingreso y carga /me',
    async (usuario) => {
      await ingresar(usuario);
      expect(auth.usuario()).toEqual(usuario);
      expect(auth.token()).toBe(TOKEN);
    },
  );

  it('POST /dev/token no lleva Authorization (aún no hay token)', async () => {
    const promesa = auth.iniciarSesion(USUARIO_EDITOR.correo);
    const dev = await pedir('POST', '/api/v1/dev/token');
    expect(dev.request.headers.has('Authorization')).toBe(false);
    dev.flush({ token: TOKEN });
    (await pedir('POST', '/api/v1/sesion')).flush(null, { status: 204, statusText: 'No Content' });
    (await pedir('GET', '/api/v1/me')).flush(USUARIO_EDITOR);
    await promesa;
  });

  it('guarda el token en memoria y en sessionStorage', async () => {
    await ingresar(USUARIO_EDITOR);
    expect(sessionStorage.getItem(CLAVE_TOKEN_DEV)).toBe(TOKEN);
  });

  it('cerrar sesión limpia token y usuario, y va a /sesion-cerrada', async () => {
    await ingresar(USUARIO_EDITOR);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await auth.cerrarSesion();
    expect(auth.token()).toBeNull();
    expect(auth.usuario()).toBeNull();
    expect(sessionStorage.getItem(CLAVE_TOKEN_DEV)).toBeNull();
    expect(navegar).toHaveBeenCalledWith('/sesion-cerrada');
  });

  it('restaura la sesión al recargar: solo pide /me, sin registrar otro ingreso', async () => {
    await ingresar(USUARIO_EDITOR);
    // Nueva "pestaña" del mismo navegador: el servicio parte vacío pero sessionStorage conserva el token.
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useExisting: DevAuthService },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(DevAuthService);
    const promesa = auth.inicializar();
    (await pedir('GET', '/api/v1/me')).flush(USUARIO_EDITOR);
    await promesa;
    expect(auth.usuario()).toEqual(USUARIO_EDITOR);
    http.expectNone('/api/v1/sesion');
  });

  it('sin token guardado, inicializar no pide nada', async () => {
    await auth.inicializar();
    http.expectNone(() => true);
    expect(auth.usuario()).toBeNull();
  });

  it('si /me rechaza el token al restaurar, deja la sesión limpia', async () => {
    sessionStorage.setItem(CLAVE_TOKEN_DEV, TOKEN);
    sessionStorage.setItem('originacion.sesion.registrada', '1');
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const promesa = auth.inicializar();
    (await pedir('GET', '/api/v1/me')).flush({}, { status: 401, statusText: 'Unauthorized' });
    await promesa;
    expect(auth.usuario()).toBeNull();
    expect(auth.token()).toBeNull();
    expect(sessionStorage.getItem(CLAVE_TOKEN_DEV)).toBeNull();
  });

  it('si el correo no es de demo (la API responde 404/400), no queda sesión', async () => {
    const promesa = auth.iniciarSesion('otro@demo.local');
    (await pedir('POST', '/api/v1/dev/token')).flush({}, { status: 400, statusText: 'Bad Request' });
    await expect(promesa).rejects.toBeDefined();
    expect(auth.token()).toBeNull();
    expect(sessionStorage.getItem(CLAVE_TOKEN_DEV)).toBeNull();
  });

  it('exige el correo para ingresar', async () => {
    await expect(auth.iniciarSesion()).rejects.toThrow();
  });

  it('el token nunca se escribe en la consola', async () => {
    const espias = (['log', 'info', 'warn', 'error', 'debug'] as const).map((metodo) =>
      vi.spyOn(console, metodo).mockImplementation(() => undefined),
    );
    await ingresar(USUARIO_EDITOR);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await auth.cerrarSesion();
    for (const espia of espias) {
      expect(JSON.stringify(espia.mock.calls)).not.toContain(TOKEN);
    }
  });

  it('Lector: puedeEditar es false y esLector true; Editor y Admin pueden editar', async () => {
    await ingresar(USUARIO_LECTOR);
    expect(auth.esLector()).toBe(true);
    expect(auth.puedeEditar()).toBe(false);
    auth.limpiarSesion();
    expect(auth.puedeEditar()).toBe(false);
    await ingresar(USUARIO_EDITOR);
    expect(auth.puedeEditar()).toBe(true);
    auth.limpiarSesion();
    await ingresar(USUARIO_ADMIN);
    expect(auth.puedeEditar()).toBe(true);
    expect(auth.esLector()).toBe(false);
  });
});

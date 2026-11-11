import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../core/auth/auth.testing';
import { PERIODO_LATIDO_MS, PERIODO_SONDEO_MS, PresenciaService, RUTA_PRESENCIA } from './presencia.service';

const ENTRADA_PEDRO = {
  usuario: USUARIO_EDITOR.correo,
  usuarioNombre: USUARIO_EDITOR.nombre,
  vistoEn: '2026-11-10T12:00:00.000Z',
};
const ENTRADA_LUIS = {
  usuario: 'luis.perez@demo.local',
  usuarioNombre: 'Luis Pérez',
  vistoEn: '2026-11-10T12:00:01.000Z',
};

describe('PresenciaService', () => {
  let auth: AuthFake;
  let servicio: PresenciaService;
  let http: HttpTestingController;
  let estadoVisibilidad: DocumentVisibilityState;

  const cambiarVisibilidad = (estado: DocumentVisibilityState) => {
    estadoVisibilidad = estado;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const avanzar = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const pendientes = (metodo: string) => http.match((r) => r.method === metodo && r.url === RUTA_PRESENCIA);

  /** Inicia sesión con Pedro y responde el primer sondeo (la presencia manda latido y sondeo al arrancar). */
  async function iniciarSesion(conectados: readonly unknown[] = []) {
    auth.fijarUsuario(USUARIO_EDITOR);
    TestBed.tick();
    await avanzar(0);
    pendientes('PUT').forEach((r) => r.flush(null, { status: 204, statusText: 'No Content' }));
    pendientes('GET').forEach((r) => r.flush(conectados));
    await avanzar(0);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    estadoVisibilidad = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => estadoVisibilidad);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), ...PROVIDERS_AUTH_FAKE],
    });
    auth = TestBed.inject(AuthFake);
    servicio = TestBed.inject(PresenciaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    servicio.detener();
    // Las peticiones que quedan en vuelo se descartan: cada prueba comprueba lo que pide.
    http.match(() => true);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('sin sesión no envía nada', async () => {
    TestBed.tick();
    await avanzar(PERIODO_LATIDO_MS * 3);
    http.expectNone(() => true);
    expect(servicio.otros()).toEqual([]);
  });

  it('al iniciar sesión late y sondea de inmediato', async () => {
    auth.fijarUsuario(USUARIO_EDITOR);
    TestBed.tick();
    await avanzar(0);
    expect(pendientes('PUT').length).toBe(1);
    expect(pendientes('GET').length).toBe(1);
  });

  it('late cada 20 s y sondea cada 5 s', async () => {
    await iniciarSesion();
    await avanzar(PERIODO_SONDEO_MS);
    expect(pendientes('GET').length).toBe(1);
    expect(pendientes('PUT').length).toBe(0);
    await avanzar(PERIODO_LATIDO_MS - PERIODO_SONDEO_MS);
    expect(pendientes('PUT').length).toBe(1);
    pendientes('GET').forEach((r) => r.flush([]));
  });

  it('no sondea mientras una petición de sondeo sigue en vuelo', async () => {
    auth.fijarUsuario(USUARIO_EDITOR);
    TestBed.tick();
    await avanzar(PERIODO_SONDEO_MS * 3);
    expect(pendientes('GET').length).toBe(1);
  });

  it('excluye al usuario actual de la lista de conectados', async () => {
    await iniciarSesion([ENTRADA_PEDRO, ENTRADA_LUIS]);
    expect(servicio.otros()).toEqual([{ correo: ENTRADA_LUIS.usuario, nombre: ENTRADA_LUIS.usuarioNombre }]);
  });

  it('un sondeo con una respuesta mal formada no rompe la lista', async () => {
    await iniciarSesion([ENTRADA_LUIS]);
    await avanzar(PERIODO_SONDEO_MS);
    pendientes('GET').forEach((r) => r.flush({ invalido: true }));
    await avanzar(0);
    expect(servicio.otros().length).toBe(1);
  });

  it('pausa latido y sondeo con la pestaña oculta y los reanuda al volver', async () => {
    await iniciarSesion();
    cambiarVisibilidad('hidden');
    await avanzar(PERIODO_LATIDO_MS * 2);
    expect(pendientes('PUT').length).toBe(0);
    expect(pendientes('GET').length).toBe(0);

    cambiarVisibilidad('visible');
    expect(pendientes('PUT').length).toBe(1);
    expect(pendientes('GET').length).toBe(1);
    pendientes('PUT').forEach((r) => r.flush(null, { status: 204, statusText: 'No Content' }));
    pendientes('GET').forEach((r) => r.flush([]));
    await avanzar(0);
  });

  it('en pagehide envía DELETE con keepalive y el token, y deja de latir', async () => {
    await iniciarSesion();
    auth.fijarToken('token-prueba');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));

    window.dispatchEvent(new Event('pagehide'));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(RUTA_PRESENCIA, {
      method: 'DELETE',
      keepalive: true,
      headers: { Authorization: 'Bearer token-prueba' },
    });
    await avanzar(PERIODO_LATIDO_MS * 2);
    expect(pendientes('PUT').length).toBe(0);
  });

  it('salir (cierre de sesión) envía DELETE con el token antes de detener la presencia', async () => {
    await iniciarSesion([ENTRADA_LUIS]);
    auth.fijarToken('token-prueba');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));

    servicio.salir();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(RUTA_PRESENCIA, {
      method: 'DELETE',
      keepalive: true,
      headers: { Authorization: 'Bearer token-prueba' },
    });
    expect(servicio.otros()).toEqual([]);
    await avanzar(PERIODO_LATIDO_MS * 2);
    expect(pendientes('PUT').length).toBe(0);
    servicio.salir(); // ya detenida: no repite el DELETE
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('en pagehide sin token no envía nada', async () => {
    await iniciarSesion();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    window.dispatchEvent(new Event('pagehide'));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('al cerrar sesión detiene los temporizadores y vacía la lista', async () => {
    await iniciarSesion([ENTRADA_LUIS]);
    expect(servicio.otros().length).toBe(1);

    auth.fijarUsuario(null);
    TestBed.tick();
    await avanzar(PERIODO_LATIDO_MS * 2);

    expect(pendientes('PUT').length).toBe(0);
    expect(pendientes('GET').length).toBe(0);
    expect(servicio.otros()).toEqual([]);
  });

  it('al cambiar de usuario reinicia la presencia con el nuevo', async () => {
    await iniciarSesion();
    auth.fijarUsuario(USUARIO_LECTOR);
    TestBed.tick();
    await avanzar(0);
    expect(pendientes('PUT').length).toBe(1);
    pendientes('PUT').forEach((r) => r.flush(null, { status: 204, statusText: 'No Content' }));
    pendientes('GET').forEach((r) => r.flush([ENTRADA_PEDRO, ENTRADA_LUIS]));
    await avanzar(0);
    expect(servicio.otros().length).toBe(2);
  });
});

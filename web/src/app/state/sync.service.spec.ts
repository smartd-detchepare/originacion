import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { SyncRespuesta } from '@originacion/contracts';
import { AuthFake, CONFIG_LOCAL, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR } from '../core/auth/auth.testing';
import { ConfigRuntime } from '../core/config/config-runtime';
import { ToastService } from '../shared/toast/toast.service';
import { ConfiguracionApi } from './configuracion.api';
import { ConfiguracionStore } from './configuracion.store';
import { AHORA_DEMO, R_RENTA, conVersion, respuestaDemo } from './configuracion.testing';
import { SyncService, textoAviso } from './sync.service';

const POLL = 2000;

function sinCambios(configVersion = 10): SyncRespuesta {
  return respuestaDemo({ items: [], configVersion });
}

describe('SyncService', () => {
  let auth: AuthFake;
  let store: ConfiguracionStore;
  let sync: SyncService;
  let estadoVisibilidad: DocumentVisibilityState;
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };

  const cambiarVisibilidad = (estado: DocumentVisibilityState) => {
    estadoVisibilidad = estado;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const avanzar = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  async function iniciarSesion() {
    auth.fijarUsuario(USUARIO_EDITOR);
    TestBed.tick();
    await avanzar(0);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    estadoVisibilidad = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => estadoVisibilidad);
    api.leer.mockReset().mockResolvedValue(respuestaDemo());
    api.cambios.mockReset().mockResolvedValue(sinCambios());
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ConfiguracionApi, useValue: api }],
    });
    TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, pollMs: POLL });
    auth = TestBed.inject(AuthFake);
    store = TestBed.inject(ConfiguracionStore);
    sync = TestBed.inject(SyncService);
  });

  afterEach(() => {
    sync.detener();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('sin sesión no pide nada', async () => {
    TestBed.tick();
    await avanzar(POLL * 3);
    expect(api.leer).not.toHaveBeenCalled();
    expect(api.cambios).not.toHaveBeenCalled();
  });

  it('al iniciar sesión carga la configuración y sondea cada pollMs con la configVersion vigente', async () => {
    await iniciarSesion();
    expect(api.leer).toHaveBeenCalledTimes(1);
    expect(store.cargada()).toBe(true);
    expect(api.cambios).not.toHaveBeenCalled();

    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(1);
    expect(api.cambios).toHaveBeenLastCalledWith(10);

    api.cambios.mockResolvedValue(sinCambios(12));
    await avanzar(POLL);
    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(3);
    expect(api.cambios).toHaveBeenLastCalledWith(12);
  });

  it('usa 2000 ms si la configuración de runtime no está cargada', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ConfiguracionApi, useValue: api }],
    });
    const otro = TestBed.inject(SyncService);
    TestBed.inject(AuthFake).fijarUsuario(USUARIO_EDITOR);
    TestBed.tick();
    await avanzar(0);
    await avanzar(1999);
    expect(api.cambios).not.toHaveBeenCalled();
    await avanzar(1);
    expect(api.cambios).toHaveBeenCalledTimes(1);
    otro.detener();
  });

  it('aplica lo que trae el sondeo y avisa con un toast', async () => {
    await iniciarSesion();
    const nuevo = conVersion(R_RENTA, 4, { on: true, value: 2800000 });
    api.cambios.mockResolvedValueOnce(respuestaDemo({ items: [nuevo], configVersion: 11 }));
    await avanzar(POLL);
    expect(store.base()['r_renta_min']).toEqual(nuevo);
    expect(store.configVersion()).toBe(11);
    const toasts = TestBed.inject(ToastService).toasts();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.mensaje).toBe('Luis Pérez actualizó "Renta mínima prospecto" (v4). Ya ves la versión nueva.');
  });

  it('el aviso de conflicto tiene su propio texto', () => {
    expect(textoAviso({ id: 'x', nombre: 'Renta', porNombre: 'Ana', version: 2, conflicto: true })).toBe(
      '⚠ Ana guardó "Renta", que tú también estás editando.',
    );
  });

  it('se pausa con la pestaña oculta y al volver sondea de inmediato y retoma el ritmo', async () => {
    await iniciarSesion();
    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(1);

    cambiarVisibilidad('hidden');
    await avanzar(POLL * 5);
    expect(api.cambios).toHaveBeenCalledTimes(1);

    cambiarVisibilidad('visible');
    await avanzar(0);
    expect(api.cambios).toHaveBeenCalledTimes(2);
    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(3);
  });

  it('si la sesión empieza con la pestaña oculta, no sondea hasta que se muestre', async () => {
    estadoVisibilidad = 'hidden';
    await iniciarSesion();
    await avanzar(POLL * 3);
    expect(api.leer).not.toHaveBeenCalled();
    cambiarVisibilidad('visible');
    await avanzar(0);
    expect(api.leer).toHaveBeenCalledTimes(1);
  });

  it('no lanza otra petición mientras la anterior sigue en vuelo', async () => {
    await iniciarSesion();
    let resolver!: (r: SyncRespuesta) => void;
    api.cambios.mockReset().mockReturnValue(new Promise<SyncRespuesta>((r) => (resolver = r)));
    await avanzar(POLL);
    await avanzar(POLL * 3);
    expect(api.cambios).toHaveBeenCalledTimes(1);

    // Tampoco al volver a mostrar la pestaña.
    cambiarVisibilidad('hidden');
    cambiarVisibilidad('visible');
    await avanzar(0);
    expect(api.cambios).toHaveBeenCalledTimes(1);

    resolver(sinCambios());
    await avanzar(0);
    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(2);
  });

  it('un error de red no detiene el bucle y se marca fuera de línea hasta el siguiente acierto', async () => {
    await iniciarSesion();
    api.cambios.mockRejectedValueOnce(new Error('sin red')).mockRejectedValueOnce(new Error('sin red'));
    await avanzar(POLL);
    expect(sync.enLinea()).toBe(false);
    await avanzar(POLL);
    expect(sync.enLinea()).toBe(false);
    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(3);
    expect(sync.enLinea()).toBe(true);
  });

  it('si la carga inicial falla, el bucle la reintenta antes de sondear', async () => {
    api.leer.mockRejectedValueOnce(new Error('sin red'));
    await iniciarSesion();
    expect(store.cargada()).toBe(false);
    expect(sync.enLinea()).toBe(false);
    await avanzar(POLL);
    expect(api.leer).toHaveBeenCalledTimes(2);
    expect(store.cargada()).toBe(true);
    expect(api.cambios).not.toHaveBeenCalled();
    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(1);
  });

  it('al cerrar sesión se detiene, vacía el store y descarta la respuesta que venía en vuelo', async () => {
    await iniciarSesion();
    let resolver!: (r: SyncRespuesta) => void;
    api.cambios.mockReset().mockReturnValue(new Promise<SyncRespuesta>((r) => (resolver = r)));
    await avanzar(POLL);
    expect(api.cambios).toHaveBeenCalledTimes(1);

    auth.fijarUsuario(null);
    TestBed.tick();
    await avanzar(0);
    expect(store.cargada()).toBe(false);
    expect(store.items()).toEqual([]);

    resolver(respuestaDemo({ items: [conVersion(R_RENTA, 9, { on: true, value: 1 })], configVersion: 99 }));
    await avanzar(POLL * 3);
    expect(api.cambios).toHaveBeenCalledTimes(1);
    expect(store.items()).toEqual([]);
    expect(store.configVersion()).toBe(0);
  });

  it('al iniciar sesión de nuevo vuelve a cargar', async () => {
    await iniciarSesion();
    auth.fijarUsuario(null);
    TestBed.tick();
    await avanzar(0);
    await iniciarSesion();
    expect(api.leer).toHaveBeenCalledTimes(2);
    expect(store.cargada()).toBe(true);
  });

  it('una renovación del usuario (mismo correo) no reinicia la carga ni descarta el borrador', async () => {
    await iniciarSesion();
    store.aplicar('r_renta_min', { on: true, value: 2500000 });
    auth.fijarUsuario({ ...USUARIO_EDITOR });
    TestBed.tick();
    await avanzar(0);
    expect(api.leer).toHaveBeenCalledTimes(1);
    expect(store.dirtyIds()).toEqual(['r_renta_min']);
  });

  it('la hora del servidor de cada sondeo mueve el reloj de los KPI', async () => {
    await iniciarSesion();
    api.cambios.mockResolvedValue({ ...sinCambios(), ahora: '2026-07-15T14:00:02.000Z' });
    await avanzar(POLL);
    expect(store.ahora()).toBe(Date.parse(AHORA_DEMO) + 2000);
  });
});

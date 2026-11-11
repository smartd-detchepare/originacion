import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthFake, CONFIG_LOCAL, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../auth/auth.testing';
import { ConfigRuntime } from '../config/config-runtime';
import { CAMBIOS_PENDIENTES } from '../auth/cambios-pendientes';
import { textoVisible } from '../../shared/texto-prueba';
import { ConfiguracionApi } from '../../state/configuracion.api';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { conVersion, PROCESO, respuestaDemo } from '../../state/configuracion.testing';
import { VIEWS, VistaId } from './views';

const RUTAS: readonly (readonly [string, VistaId])[] = [
  ['/restricciones', 'restricciones'],
  ['/novedades', 'novedades'],
  ['/parametros', 'parametros'],
  ['/actividad', 'monitoreo'],
];

describe('ShellComponent', () => {
  let harness: RouterTestingHarness;
  let pendientesDelBorrador: number | boolean;

  const el = () => harness.routeNativeElement as HTMLElement;
  const texto = (selector: string) => el().querySelector(selector)?.textContent?.trim();

  beforeEach(async () => {
    pendientesDelBorrador = false;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter(routes),
        ...PROVIDERS_AUTH_FAKE,
        { provide: CAMBIOS_PENDIENTES, useValue: () => pendientesDelBorrador },
        {
          provide: ConfiguracionApi,
          useValue: { leer: () => Promise.resolve(respuestaDemo()), cambios: vi.fn(), guardar: vi.fn() },
        },
      ],
    });
    TestBed.inject(ConfigRuntime).fijar(CONFIG_LOCAL);
    TestBed.inject(AuthFake).fijarUsuario(USUARIO_EDITOR);
    harness = await RouterTestingHarness.create();
  });

  it('redirige la raíz a /restricciones', async () => {
    await harness.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/restricciones');
  });

  it.each(RUTAS)('muestra título, migas y descripción de %s según VIEWS', async (url, id) => {
    await harness.navigateByUrl(url);
    harness.detectChanges();
    expect(texto('h1')).toBe(VIEWS[id].title);
    expect(texto('.crumbs')).toBe(VIEWS[id].crumb);
    expect(texto('.view-desc')).toBe(VIEWS[id].desc);
  });

  it('cambia el título al navegar entre rutas', async () => {
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(texto('h1')).toBe('Restricciones');
    await harness.navigateByUrl('/novedades');
    harness.detectChanges();
    expect(texto('h1')).toBe('Validación de novedades');
    await harness.navigateByUrl('/parametros');
    harness.detectChanges();
    expect(texto('h1')).toBe('Parámetros del proceso');
  });

  it('marca con aria-current solo el enlace de la ruta activa', async () => {
    await harness.navigateByUrl('/novedades');
    harness.detectChanges();
    const activos = Array.from(el().querySelectorAll('.nav a[aria-current="page"]'));
    expect(activos.map((a) => a.textContent?.trim())).toEqual(['Novedades']);
  });

  it('muestra los textos del menú del prototipo, sin Excepciones mientras el flag esté apagado', async () => {
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    const items = Array.from(el().querySelectorAll('.nav > *')).map((n) => n.textContent?.trim());
    expect(items).toEqual([
      'Gestión',
      'Restricciones',
      'Novedades',
      'Parámetros del proceso',
      'Monitoreo',
      'Registro de actividad',
    ]);
  });

  it('muestra Excepciones por RUT cuando el flag está activo', async () => {
    TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, features: { excepciones: true } });
    await harness.navigateByUrl('/excepciones');
    harness.detectChanges();
    expect(texto('h1')).toBe('Excepciones por RUT');
    const items = Array.from(el().querySelectorAll('.nav a')).map((n) => n.textContent?.trim());
    expect(items).toContain('Excepciones por RUT');
  });

  it('/excepciones redirige a /restricciones si el flag está apagado', async () => {
    await harness.navigateByUrl('/excepciones');
    expect(TestBed.inject(Router).url).toBe('/restricciones');
  });

  it('no muestra puntos de cambios pendientes con valor 0', async () => {
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(el().querySelectorAll('.dot').length).toBe(0);
  });

  describe('sesión', () => {
    const abrirModal = () => {
      TestBed.tick();
      return document.querySelector('ui-modal');
    };
    afterEach(() => TestBed.inject(Dialog).closeAll());
    const botonSalir = () => el().querySelector<HTMLButtonElement>('.btn-logout');

    it('muestra nombre, rol y avatar con las iniciales del usuario', async () => {
      await harness.navigateByUrl('/restricciones');
      harness.detectChanges();
      expect(texto('.user-name')).toBe('Pedro Soto');
      expect(texto('.user-role')).toBe('Editor');
      expect(texto('.avatar')).toBe('PS');
    });

    it('el switch maestro se muestra siempre: habilitado para el Editor, deshabilitado (no oculto) para el Lector', async () => {
      await harness.navigateByUrl('/restricciones');
      harness.detectChanges();
      const entrada = () => el().querySelector<HTMLInputElement>('.master input[role="switch"]');
      expect(entrada()).not.toBeNull();
      expect(entrada()?.disabled).toBe(true); // configuración aún sin cargar
      await TestBed.inject(ConfiguracionStore).cargar();
      harness.detectChanges();
      expect(entrada()?.disabled).toBe(false);
      TestBed.inject(AuthFake).fijarUsuario(USUARIO_LECTOR);
      harness.detectChanges();
      expect(entrada()).not.toBeNull();
      expect(entrada()?.disabled).toBe(true);
      expect(texto('.user-role')).toBe('Lector');
    });

    it('con el proceso detenido muestra el banner rojo con la fecha y quién lo detuvo; activo, no hay banner', async () => {
      await harness.navigateByUrl('/restricciones');
      harness.detectChanges();
      const store = TestBed.inject(ConfiguracionStore);
      await store.cargar();
      harness.detectChanges();
      expect(el().querySelector('ui-banner')).toBeNull();

      store.aplicarSync([conVersion(PROCESO, 5, { activo: false, hasta: '2099-03-05' }, 'Luis Pérez')]);
      harness.detectChanges();
      const banner = el().querySelector('ui-banner .banner.off');
      expect(textoVisible(banner)).toBe(
        'Proceso detenido hasta el 05-03-2099 (risk-start): no se generan nuevas ofertas ni se actualiza el tablón. Detenido por Luis Pérez.',
      );
      expect(el().querySelector('.master .cal')?.getAttribute('aria-label')).toBe('Detenido hasta el 05-03-2099');

      store.aplicarSync([conVersion(PROCESO, 6, { activo: false, hasta: null }, 'Luis Pérez')]);
      harness.detectChanges();
      expect(textoVisible(el().querySelector('ui-banner'))).toContain(
        'Proceso detenido indefinidamente, hasta que se reactive',
      );
      expect(el().querySelector('.master .cal')).toBeNull();
    });

    it('monta el contenedor de avisos', async () => {
      await harness.navigateByUrl('/restricciones');
      harness.detectChanges();
      expect(el().querySelector('ui-toast-host')).not.toBeNull();
    });

    it('sin cambios pendientes: pregunta "¿Quieres cerrar tu sesión?" y cierra al confirmar', async () => {
      await harness.navigateByUrl('/restricciones');
      harness.detectChanges();
      botonSalir()?.click();
      await vi.waitFor(() => expect(abrirModal()).not.toBeNull());
      expect(abrirModal()?.textContent).toContain('¿Quieres cerrar tu sesión?');
      const confirmar = Array.from(abrirModal()?.querySelectorAll('button') ?? []).find(
        (b) => b.textContent?.trim() === 'Cerrar sesión',
      );
      confirmar?.click();
      await vi.waitFor(() => expect(TestBed.inject(AuthFake).cierres).toBe(1));
    });

    it('con cambios pendientes: avisa cuántos se pierden; al cancelar no cierra la sesión', async () => {
      pendientesDelBorrador = 2;
      await harness.navigateByUrl('/restricciones');
      harness.detectChanges();
      botonSalir()?.click();
      await vi.waitFor(() => expect(abrirModal()).not.toBeNull());
      expect(abrirModal()?.textContent).toContain(
        'Tienes 2 cambios sin guardar. Si cierras sesión ahora, se perderán.',
      );
      const cancelar = Array.from(abrirModal()?.querySelectorAll('button') ?? []).find(
        (b) => b.textContent?.trim() === 'Cancelar',
      );
      cancelar?.click();
      await vi.waitFor(() => expect(abrirModal()).toBeNull());
      expect(TestBed.inject(AuthFake).cierres).toBe(0);
    });
  });
});

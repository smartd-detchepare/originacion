import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthFake, CONFIG_LOCAL, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../../auth/auth.testing';
import { CAMBIOS_PENDIENTES } from '../../auth/cambios-pendientes';
import { ConfigRuntime } from '../../config/config-runtime';
import { PresenciaService } from '../../../state/presencia.service';
import { CLAVE_MENU_COLAPSADO } from '../menu-colapsado';
import { MenuLateral, PuntosMenu } from './menu-lateral';

const SIN_PUNTOS: PuntosMenu = { restricciones: 0, novedades: 0, excepciones: 0, parametros: 0 };

describe('MenuLateral', () => {
  let fixture: ComponentFixture<MenuLateral>;
  let pendientesDelBorrador: number | boolean;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (selector: string) => el().querySelector(selector)?.textContent?.trim();
  const boton = () => el().querySelector<HTMLButtonElement>('.btn-menu');
  const fijarPuntos = (puntos: Partial<PuntosMenu>) => {
    fixture.componentRef.setInput('puntos', { ...SIN_PUNTOS, ...puntos });
    fixture.detectChanges();
  };

  /** Rutas mínimas: solo importa la URL activa para `aria-current`. */
  const rutas = ['restricciones', 'novedades', 'parametros', 'actividad', 'excepciones', 'variables', 'usuarios'].map(
    (path) => ({ path, children: [] }),
  );

  function configurar(guardado: boolean) {
    localStorage.removeItem(CLAVE_MENU_COLAPSADO);
    if (guardado) {
      localStorage.setItem(CLAVE_MENU_COLAPSADO, 'true');
    }
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter(rutas),
        ...PROVIDERS_AUTH_FAKE,
        { provide: CAMBIOS_PENDIENTES, useValue: () => pendientesDelBorrador },
      ],
    });
    TestBed.inject(ConfigRuntime).fijar(CONFIG_LOCAL);
    TestBed.inject(AuthFake).fijarUsuario(USUARIO_EDITOR);
    fixture = TestBed.createComponent(MenuLateral);
    fixture.componentRef.setInput('puntos', SIN_PUNTOS);
    fixture.detectChanges();
  }

  beforeEach(() => {
    pendientesDelBorrador = false;
    configurar(false);
  });
  afterEach(() => localStorage.removeItem(CLAVE_MENU_COLAPSADO));

  it('marca con aria-current solo el enlace de la ruta activa', async () => {
    await TestBed.inject(Router).navigateByUrl('/novedades');
    fixture.detectChanges();
    const activos = Array.from(el().querySelectorAll('.nav a[aria-current="page"]'));
    expect(activos.map((a) => a.textContent?.trim())).toEqual(['Novedades']);
  });

  it('muestra los textos del menú del prototipo, sin Excepciones mientras el flag esté apagado', () => {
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

  it('muestra Excepciones por RUT cuando el flag está activo', () => {
    TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, features: { excepciones: true } });
    fixture.detectChanges();
    const items = Array.from(el().querySelectorAll('.nav a')).map((n) => n.textContent?.trim());
    expect(items).toContain('Excepciones por RUT');
  });

  it('no muestra puntos de cambios pendientes con valor 0', () => {
    fijarPuntos({ restricciones: 0, novedades: 0, excepciones: 0, parametros: 0 });
    expect(el().querySelectorAll('.dot').length).toBe(0);
  });

  it('muestra un punto con la cantidad en cada sección con cambios', () => {
    TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, features: { excepciones: true } });
    fijarPuntos({ restricciones: 2, novedades: 0, excepciones: 1, parametros: 3 });
    const puntos = Array.from(el().querySelectorAll('.nav a')).map((a) => a.querySelector('.dot')?.textContent?.trim());
    expect(puntos).toEqual(['2', undefined, '1', '3', undefined]);
  });

  it('solo el Admin ve la sección de administración', () => {
    expect(el().textContent).not.toContain('Catálogo de variables');
    TestBed.inject(AuthFake).fijarUsuario({ ...USUARIO_EDITOR, rol: 'Admin' });
    fixture.detectChanges();
    const items = Array.from(el().querySelectorAll('.nav a')).map((n) => n.textContent?.trim());
    expect(items).toEqual([
      'Restricciones',
      'Novedades',
      'Parámetros del proceso',
      'Registro de actividad',
      'Catálogo de variables',
      'Usuarios',
    ]);
  });

  describe('colapsable', () => {
    it('arranca expandido y el botón alterna el estado, la clase y aria-expanded', () => {
      const host = el();
      expect(boton()?.getAttribute('aria-expanded')).toBe('true');
      expect(boton()?.getAttribute('aria-label')).toBe('Colapsar menú lateral');
      expect(boton()?.getAttribute('aria-controls')).toBe('menu-lateral');
      expect(el().querySelector('#menu-lateral')).not.toBeNull();
      expect(host.classList.contains('colapsado')).toBe(false);

      boton()?.click();
      fixture.detectChanges();
      expect(boton()?.getAttribute('aria-expanded')).toBe('false');
      expect(boton()?.getAttribute('aria-label')).toBe('Expandir menú lateral');
      expect(host.classList.contains('colapsado')).toBe(true);

      boton()?.click();
      fixture.detectChanges();
      expect(boton()?.getAttribute('aria-expanded')).toBe('true');
      expect(host.classList.contains('colapsado')).toBe(false);
    });

    it('guarda el estado en localStorage', () => {
      boton()?.click();
      expect(localStorage.getItem(CLAVE_MENU_COLAPSADO)).toBe('true');
      boton()?.click();
      expect(localStorage.getItem(CLAVE_MENU_COLAPSADO)).toBe('false');
    });

    it('si estaba guardado como colapsado, arranca colapsado', () => {
      TestBed.resetTestingModule();
      configurar(true);
      expect(boton()?.getAttribute('aria-expanded')).toBe('false');
      expect(el().classList.contains('colapsado')).toBe(true);
    });

    it('colapsado, los enlaces conservan su nombre y tienen tooltip con el destino', () => {
      boton()?.click();
      fixture.detectChanges();
      const enlaces = Array.from(el().querySelectorAll<HTMLAnchorElement>('.nav a'));
      expect(enlaces.map((a) => a.querySelector('.txt')?.textContent)).toEqual([
        'Restricciones',
        'Novedades',
        'Parámetros del proceso',
        'Registro de actividad',
      ]);
      expect(enlaces.map((a) => a.dataset['tip'])).toEqual([
        'Restricciones',
        'Novedades',
        'Parámetros del proceso',
        'Registro de actividad',
      ]);
      expect(enlaces.every((a) => a.classList.contains('tooltip-oscuro-pseudo'))).toBe(true);
      expect(el().querySelector('.btn-logout')?.getAttribute('data-tip')).toBe('Cerrar sesión');
      expect(el().querySelector('.btn-logout')?.hasAttribute('title')).toBe(false);
      expect(el().querySelector('.avatar')?.getAttribute('data-tip')).toContain(USUARIO_EDITOR.nombre);
    });

    it('colapsado, los puntos de cambios pendientes siguen en el DOM con su aria-label', () => {
      TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, features: { excepciones: true } });
      fijarPuntos({ excepciones: 1 });
      boton()?.click();
      fixture.detectChanges();
      const punto = el().querySelector('.nav .dot');
      expect(punto?.textContent?.trim()).toBe('1');
      expect(punto?.getAttribute('aria-label')).toBe('1 cambios pendientes');
    });
  });

  describe('sesión', () => {
    const abrirModal = () => {
      TestBed.tick();
      return document.querySelector('ui-modal');
    };
    afterEach(() => TestBed.inject(Dialog).closeAll());
    const botonSalir = () => el().querySelector<HTMLButtonElement>('.btn-logout');

    it('muestra nombre, rol y avatar con las iniciales del usuario', () => {
      expect(texto('.user-name')).toBe('Pedro Soto');
      expect(texto('.user-role')).toBe('Editor');
      expect(texto('.avatar')).toBe('PS');
      expect(botonSalir()?.getAttribute('title')).toBe('Cerrar sesión');
    });

    it('sigue al usuario de la sesión', () => {
      TestBed.inject(AuthFake).fijarUsuario(USUARIO_LECTOR);
      fixture.detectChanges();
      expect(texto('.user-role')).toBe('Lector');
    });

    it('sin cambios pendientes: pregunta "¿Quieres cerrar tu sesión?" y cierra al confirmar', async () => {
      botonSalir()?.click();
      await vi.waitFor(() => expect(abrirModal()).not.toBeNull());
      expect(abrirModal()?.textContent).toContain('¿Quieres cerrar tu sesión?');
      const confirmar = Array.from(abrirModal()?.querySelectorAll('button') ?? []).find(
        (b) => b.textContent?.trim() === 'Cerrar sesión',
      );
      const salida = vi.spyOn(TestBed.inject(PresenciaService), 'salir').mockImplementation(() => undefined);
      confirmar?.click();
      await vi.waitFor(() => expect(TestBed.inject(AuthFake).cierres).toBe(1));
      expect(salida).toHaveBeenCalledTimes(1); // el DELETE de presencia sale antes de borrar el token
    });

    it('con cambios pendientes: avisa cuántos se pierden; al cancelar no cierra la sesión', async () => {
      pendientesDelBorrador = 2;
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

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
import { Reloj } from '../../shared/reloj/reloj';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { ExcepcionesApi } from '../../state/excepciones.api';
import { ExcepcionesStore } from '../../state/excepciones.store';
import { PresenciaService } from '../../state/presencia.service';
import { LISTA_DEMO, RUT_NUEVO } from '../../state/excepciones.testing';
import {
  conVersion,
  MIE_10_00,
  MIE_23_30,
  N_CUOTAS,
  PROCESO,
  R_RENTA,
  respuestaDemo,
} from '../../state/configuracion.testing';
import { ToastService } from '../../shared/toast/toast.service';
import { CLAVE_MENU_COLAPSADO } from './menu-colapsado';
import { FlujoGuardado } from './guardar-cambios/flujo-guardado';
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

  afterEach(() => localStorage.removeItem(CLAVE_MENU_COLAPSADO));

  beforeEach(async () => {
    localStorage.removeItem(CLAVE_MENU_COLAPSADO);
    pendientesDelBorrador = false;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter(routes),
        ...PROVIDERS_AUTH_FAKE,
        { provide: CAMBIOS_PENDIENTES, useValue: () => pendientesDelBorrador },
        {
          provide: ExcepcionesApi,
          useValue: { listarTodas: () => Promise.resolve([...LISTA_DEMO]), guardar: vi.fn() },
        },
        {
          provide: ConfiguracionApi,
          useValue: { leer: () => Promise.resolve(respuestaDemo()), cambios: vi.fn(), guardar: vi.fn() },
        },
      ],
    });
    TestBed.inject(ConfigRuntime).fijar(CONFIG_LOCAL);
    TestBed.inject(AuthFake).fijarUsuario(USUARIO_EDITOR);
    TestBed.inject(Reloj).fijar(MIE_10_00);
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

  it.each(['/restricciones', '/novedades', '/parametros'])(
    'muestra la franja de indicadores en el header en %s',
    async (url) => {
      await harness.navigateByUrl(url);
      harness.detectChanges();
      expect(el().querySelector('.topbar section[aria-label="Indicadores"]')).not.toBeNull();
      expect(el().querySelector('.content app-kpis-cabecera')).toBeNull();
    },
  );

  it('no muestra la franja en el registro de actividad', async () => {
    await harness.navigateByUrl('/actividad');
    harness.detectChanges();
    expect(el().querySelector('app-kpis-cabecera')).toBeNull();
  });

  it('resalta la celda de la página actual y ninguna en Parámetros; las celdas no son enlaces', async () => {
    const actuales = () =>
      Array.from(el().querySelectorAll('app-kpis-cabecera .celda.actual')).map((a) =>
        a.querySelector('.etq')?.textContent?.trim(),
      );
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(actuales()).toEqual(['Restricciones activas']);
    expect(el().querySelectorAll('app-kpis-cabecera .celda')).toHaveLength(4);
    expect(el().querySelectorAll('app-kpis-cabecera a')).toHaveLength(0);
    await harness.navigateByUrl('/novedades');
    harness.detectChanges();
    expect(actuales()).toEqual(['Novedades activas']);
    await harness.navigateByUrl('/parametros');
    harness.detectChanges();
    expect(actuales()).toEqual([]);
  });

  it('muestra el ícono de la sección junto al título', async () => {
    await harness.navigateByUrl('/novedades');
    harness.detectChanges();
    const icono = el().querySelector('h1 app-icono-vista svg path');
    expect(icono?.getAttribute('d')).toBe('M3 12h4l3 8 4-16 3 8h4');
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

  it('con el flag activo, /excepciones muestra la lista real y sus cambios cuentan en el menú y en la barra de guardado', async () => {
    TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, features: { excepciones: true } });
    await harness.navigateByUrl('/excepciones');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el().querySelectorAll('app-excepciones tbody tr')).toHaveLength(3);
    });
    expect(el().querySelector('ui-savebar strong')?.textContent).toBe('0 cambios sin guardar'); // la barra está oculta (inert)

    TestBed.inject(ExcepcionesStore).agregar([RUT_NUEVO], { tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: null });
    harness.detectChanges();
    const menu = Array.from(el().querySelectorAll('.nav a')).find((a) =>
      a.textContent?.includes('Excepciones por RUT'),
    );
    expect(menu?.querySelector('.dot')?.textContent?.trim()).toBe('1');
    expect(el().querySelector('ui-savebar strong')?.textContent).toBe('1 cambio sin guardar');
    expect(el().querySelector('ui-savebar')?.textContent).toContain('Excepciones por RUT: 1');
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

  describe('menú lateral colapsable', () => {
    const boton = () => el().querySelector<HTMLButtonElement>('.btn-menu');
    const abrirRestricciones = async () => {
      await harness.navigateByUrl('/restricciones');
      harness.detectChanges();
    };

    it('arranca expandido y el botón alterna el estado, la clase y aria-expanded', async () => {
      await abrirRestricciones();
      const host = el();
      expect(boton()?.getAttribute('aria-expanded')).toBe('true');
      expect(boton()?.getAttribute('aria-label')).toBe('Colapsar menú lateral');
      expect(boton()?.getAttribute('aria-controls')).toBe('menu-lateral');
      expect(el().querySelector('#menu-lateral')).not.toBeNull();
      expect(host.classList.contains('menu-colapsado')).toBe(false);

      boton()?.click();
      harness.detectChanges();
      expect(boton()?.getAttribute('aria-expanded')).toBe('false');
      expect(boton()?.getAttribute('aria-label')).toBe('Expandir menú lateral');
      expect(host.classList.contains('menu-colapsado')).toBe(true);

      boton()?.click();
      harness.detectChanges();
      expect(boton()?.getAttribute('aria-expanded')).toBe('true');
      expect(host.classList.contains('menu-colapsado')).toBe(false);
    });

    it('guarda el estado en localStorage', async () => {
      await abrirRestricciones();
      boton()?.click();
      expect(localStorage.getItem(CLAVE_MENU_COLAPSADO)).toBe('true');
      boton()?.click();
      expect(localStorage.getItem(CLAVE_MENU_COLAPSADO)).toBe('false');
    });

    it('si estaba guardado como colapsado, arranca colapsado', async () => {
      localStorage.setItem(CLAVE_MENU_COLAPSADO, 'true');
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideRouter(routes),
          ...PROVIDERS_AUTH_FAKE,
          { provide: CAMBIOS_PENDIENTES, useValue: () => false },
          { provide: ExcepcionesApi, useValue: { listarTodas: () => Promise.resolve([]), guardar: vi.fn() } },
          {
            provide: ConfiguracionApi,
            useValue: { leer: () => Promise.resolve(respuestaDemo()), cambios: vi.fn(), guardar: vi.fn() },
          },
        ],
      });
      TestBed.inject(ConfigRuntime).fijar(CONFIG_LOCAL);
      TestBed.inject(AuthFake).fijarUsuario(USUARIO_EDITOR);
      harness = await RouterTestingHarness.create();
      await abrirRestricciones();
      expect(boton()?.getAttribute('aria-expanded')).toBe('false');
    });

    it('colapsado, los enlaces conservan su nombre y tienen tooltip con el destino', async () => {
      await abrirRestricciones();
      boton()?.click();
      harness.detectChanges();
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
      expect(el().querySelector('.avatar')?.getAttribute('data-tip')).toContain(USUARIO_EDITOR.nombre);
    });

    it('colapsado, los puntos de cambios pendientes siguen en el DOM con su aria-label', async () => {
      TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, features: { excepciones: true } });
      await harness.navigateByUrl('/excepciones');
      harness.detectChanges();
      TestBed.inject(ExcepcionesStore).agregar([RUT_NUEVO], { tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: null });
      boton()?.click();
      harness.detectChanges();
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
      const salida = vi.spyOn(TestBed.inject(PresenciaService), 'salir').mockImplementation(() => undefined);
      confirmar?.click();
      await vi.waitFor(() => expect(TestBed.inject(AuthFake).cierres).toBe(1));
      expect(salida).toHaveBeenCalledTimes(1); // el DELETE de presencia sale antes de borrar el token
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
  describe('barra de guardado y aviso de cambios remotos', () => {
    afterEach(() => TestBed.inject(Dialog).closeAll());
    const barra = () => el().querySelector('ui-savebar .savebar') as HTMLElement;
    const botones = () => Array.from(barra().querySelectorAll('button'));

    async function abrir() {
      await harness.navigateByUrl('/restricciones');
      const store = TestBed.inject(ConfiguracionStore);
      await store.cargar();
      harness.detectChanges();
      return store;
    }

    it('está oculta sin cambios y aparece con el conteo y el detalle por pantalla del prototipo', async () => {
      const store = await abrir();
      expect(barra().classList.contains('show')).toBe(false);
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('r_mora_dir_cmf', { on: true, meses: 3, monto: 0 });
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 });
      store.aplicar('p_full', { value: '2026-08-01' });
      harness.detectChanges();
      expect(barra().classList.contains('show')).toBe(true);
      expect(barra().querySelector('strong')?.textContent).toBe('4 cambios sin guardar');
      expect(barra().querySelector('.detalle')?.textContent).toBe(
        'Restricciones: 2 · Validación de novedades: 1 · Parámetros del proceso: 1',
      );
      store.descartar();
      harness.detectChanges();
      expect(barra().classList.contains('show')).toBe(false);
    });

    it('Guardar abre el modal "Guardar cambios" y Descartar el de confirmación', async () => {
      const store = await abrir();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      harness.detectChanges();
      botones()[1]?.click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(document.querySelector('ui-modal h3')?.textContent).toBe('Guardar cambios');
      });
      TestBed.inject(Dialog).closeAll();
      await vi.waitFor(() => expect(TestBed.inject(FlujoGuardado).ocupado()).toBe(false));
      botones()[0]?.click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(document.querySelector('ui-modal h3')?.textContent).toBe('Descartar cambios');
      });
    });

    it('el botón Guardar queda deshabilitado para el Lector', async () => {
      await abrir();
      expect(botones()[1]?.disabled).toBe(false);
      TestBed.inject(AuthFake).fijarUsuario(USUARIO_LECTOR);
      harness.detectChanges();
      expect(botones()[1]?.disabled).toBe(true);
    });

    it('con un cambio remoto sobre un ítem editado muestra el banner (singular y plural) y lo quita al resolverlo', async () => {
      const store = await abrir();
      expect(el().querySelector('ui-banner .banner.remote')).toBeNull();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      harness.detectChanges();
      expect(textoVisible(el().querySelector('ui-banner .banner.remote'))).toBe(
        '1 campo que estás editando fue modificado por otro analista. Al guardar podrás elegir qué versión conservar.',
      );
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 });
      store.aplicarSync([conVersion(N_CUOTAS, 4, { on: true, monto: 1, meses: 1 })]);
      harness.detectChanges();
      expect(textoVisible(el().querySelector('ui-banner .banner.remote'))).toContain(
        '2 campos que estás editando fueron modificados por otro analista.',
      );
      store.descartar();
      harness.detectChanges();
      expect(el().querySelector('ui-banner .banner.remote')).toBeNull();
    });

    it('la pantalla marca el ítem en conflicto con la nota "guardó este campo" y "Usar la suya" lo resuelve', async () => {
      const store = await abrir();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      harness.detectChanges();
      const tarjeta = el().querySelector('[data-item="r_renta_min"]') as HTMLElement;
      expect(tarjeta.classList.contains('conflict')).toBe(true);
      expect(textoVisible(tarjeta.querySelector('.remote-msg'))).toContain(
        'Luis Pérez guardó este campo (v4) mientras lo editabas: Renta mínima: $2.800.000',
      );
      (tarjeta.querySelector('.remote-msg button') as HTMLButtonElement).click();
      harness.detectChanges();
      expect(tarjeta.classList.contains('conflict')).toBe(false);
      expect(store.dirtyIds()).toEqual([]);
      expect(store.draft()['r_renta_min']).toEqual({ on: true, value: 2800000 });
    });
  });

  describe('bloqueo horario (p_bloqueo 23:00 a 04:00, hora de Santiago)', () => {
    afterEach(() => TestBed.inject(Dialog).closeAll());
    const banner = () => el().querySelector('ui-banner .banner.lock') as HTMLElement | null;
    const barraGuardar = () => el().querySelector('ui-savebar .btn.primary') as HTMLButtonElement;
    const switchMaestro = () => el().querySelector('input[role="switch"]') as HTMLInputElement;
    const reloj = () => TestBed.inject(Reloj);
    const toasts = () =>
      TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.mensaje);

    async function abrirConCambio() {
      await harness.navigateByUrl('/restricciones');
      const store = TestBed.inject(ConfiguracionStore);
      await store.cargar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      harness.detectChanges();
      return store;
    }

    it('fuera del horario: sin banner, con switch y Guardar habilitados', async () => {
      await abrirConCambio();
      expect(banner()).toBeNull();
      expect(switchMaestro().disabled).toBe(false);
      expect(barraGuardar().disabled).toBe(false);
    });

    it('dentro del horario: banner con el horario, switch y Guardar deshabilitados; Descartar sigue activo', async () => {
      await abrirConCambio();
      reloj().fijar(MIE_23_30);
      harness.detectChanges();
      expect(textoVisible(banner())).toBe(
        'Edición bloqueada hasta las 04:00. Entre las 23:00 y las 04:00 el proceso diario usa la configuración vigente: puedes revisar, pero no modificar.',
      );
      expect(switchMaestro().disabled).toBe(true);
      expect(barraGuardar().disabled).toBe(true);
      expect(barraGuardar().title).toBe('Edición bloqueada hasta las 04:00');
      const descartar = Array.from(el().querySelectorAll<HTMLButtonElement>('ui-savebar button')).find(
        (b) => b.textContent?.trim() === 'Descartar',
      );
      expect(descartar?.disabled).toBe(false);
    });

    it('puedeEditar sigue al reloj: Editor editable fuera del horario, no dentro; Lector nunca', async () => {
      const store = await abrirConCambio();
      expect(store.bloqueo().locked).toBe(false);
      expect(store.puedeEditar()).toBe(true);
      reloj().fijar(MIE_23_30);
      expect(store.bloqueo().locked).toBe(true);
      expect(store.puedeEditar()).toBe(false);
      reloj().fijar(MIE_10_00);
      expect(store.puedeEditar()).toBe(true);
      TestBed.inject(AuthFake).fijarUsuario(USUARIO_LECTOR);
      expect(store.puedeEditar()).toBe(false);
    });

    it('avisa con un toast al empezar y al terminar el bloqueo', async () => {
      await abrirConCambio();
      reloj().fijar(Date.parse('2026-07-16T02:59:00.000Z')); // 22:59
      harness.detectChanges();
      expect(toasts()).toEqual([]);
      reloj().fijar(Date.parse('2026-07-16T03:00:00.000Z')); // 23:00
      harness.detectChanges();
      expect(toasts()).toEqual(['🔒 Comenzó el bloqueo de edición (hasta las 04:00)']);
      reloj().fijar(Date.parse('2026-07-16T08:00:00.000Z')); // 04:00
      harness.detectChanges();
      expect(toasts()).toEqual([
        '🔒 Comenzó el bloqueo de edición (hasta las 04:00)',
        'Terminó el bloqueo: ya puedes modificar',
      ]);
    });
  });
});

import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Usuario } from '@originacion/contracts';
import { routes } from '../../app.routes';
import {
  AuthFake,
  CONFIG_LOCAL,
  PROVIDERS_AUTH_FAKE,
  USUARIO_ADMIN,
  USUARIO_EDITOR,
  USUARIO_LECTOR,
} from '../../core/auth/auth.testing';
import { ConfigRuntime } from '../../core/config/config-runtime';
import { Reloj } from '../../shared/reloj/reloj';
import { ConfiguracionApi } from '../../state/configuracion.api';
import { MIE_10_00, respuestaDemo } from '../../state/configuracion.testing';
import { ExcepcionesApi } from '../../state/excepciones.api';
import { VariablesApi } from './variables.api';
import { respuestaLista } from './variables.testing';

describe('Catálogo de variables: menú y ruta según el rol', () => {
  const variablesApi = { listar: vi.fn(), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() };
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;
  const enlaces = () => Array.from(el().querySelectorAll('.nav a')).map((a) => a.textContent?.trim());
  const titulos = () => Array.from(el().querySelectorAll('.nav-title')).map((a) => a.textContent?.trim());

  async function iniciar(usuario: Usuario) {
    TestBed.inject(AuthFake).fijarUsuario(usuario);
    harness = await RouterTestingHarness.create();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    variablesApi.listar.mockResolvedValue(respuestaLista());
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter(routes),
        ...PROVIDERS_AUTH_FAKE,
        { provide: VariablesApi, useValue: variablesApi },
        { provide: ExcepcionesApi, useValue: { listarTodas: () => Promise.resolve([]), guardar: vi.fn() } },
        {
          provide: ConfiguracionApi,
          useValue: { leer: () => Promise.resolve(respuestaDemo()), cambios: vi.fn(), guardar: vi.fn() },
        },
      ],
    });
    TestBed.inject(ConfigRuntime).fijar(CONFIG_LOCAL);
    TestBed.inject(Reloj).fijar(MIE_10_00);
  });

  it('Admin: ve «Catálogo de variables» en una sección «Administración» y entra a la pantalla', async () => {
    await iniciar(USUARIO_ADMIN);
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(titulos()).toEqual(['Gestión', 'Monitoreo', 'Administración']);
    expect(enlaces()).toContain('Catálogo de variables');

    await harness.navigateByUrl('/variables');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el().querySelectorAll('app-variables tbody tr')).toHaveLength(3);
    });
    expect(TestBed.inject(Router).url).toBe('/variables');
    expect(el().querySelector('h1')?.textContent?.trim()).toBe('Catálogo de variables');
    expect(el().querySelector('.crumbs')?.textContent?.trim()).toBe('Administración / Catálogo de variables');
    expect(el().querySelector('.view-desc')?.textContent?.trim()).toBeTruthy();
    const activos = Array.from(el().querySelectorAll('.nav a[aria-current="page"]')).map((a) => a.textContent?.trim());
    expect(activos).toEqual(['Catálogo de variables']);
    expect(el().querySelector('app-kpis-cabecera')).toBeNull();
    expect(variablesApi.listar).toHaveBeenCalledWith({});
  });

  it.each([
    ['Editor', USUARIO_EDITOR],
    ['Lector', USUARIO_LECTOR],
  ])('%s: no ve la entrada del menú ni la sección «Administración»', async (_rol, usuario) => {
    await iniciar(usuario);
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(enlaces()).not.toContain('Catálogo de variables');
    expect(titulos()).not.toContain('Administración');
  });

  it.each([
    ['Editor', USUARIO_EDITOR],
    ['Lector', USUARIO_LECTOR],
  ])('%s: al entrar por la URL /variables vuelve al inicio y no se llama a la API', async (_rol, usuario) => {
    await iniciar(usuario);
    await harness.navigateByUrl('/variables');
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/restricciones');
    expect(el().querySelector('app-variables')).toBeNull();
    expect(variablesApi.listar).not.toHaveBeenCalled();
  });
});

import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { ConfigRuntime as ConfigRuntimeDatos, Usuario } from '@originacion/contracts';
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
import { VariablesApi } from '../variables/variables.api';
import { UsuariosApi } from './usuarios.api';
import { respuestaLista } from './usuarios.testing';

describe('Usuarios: menú y ruta según el rol y el modo de autenticación', () => {
  const usuariosApi = { listar: vi.fn(), crear: vi.fn(), editar: vi.fn() };
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;
  const enlaces = () => Array.from(el().querySelectorAll('.nav a')).map((a) => a.textContent?.trim());

  async function iniciar(usuario: Usuario, config: ConfigRuntimeDatos = CONFIG_LOCAL) {
    TestBed.inject(ConfigRuntime).fijar(config);
    TestBed.inject(AuthFake).fijarUsuario(usuario);
    harness = await RouterTestingHarness.create();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    usuariosApi.listar.mockResolvedValue(respuestaLista());
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter(routes),
        ...PROVIDERS_AUTH_FAKE,
        { provide: UsuariosApi, useValue: usuariosApi },
        { provide: VariablesApi, useValue: { listar: vi.fn() } },
        { provide: ExcepcionesApi, useValue: { listarTodas: () => Promise.resolve([]), guardar: vi.fn() } },
        {
          provide: ConfiguracionApi,
          useValue: { leer: () => Promise.resolve(respuestaDemo()), cambios: vi.fn(), guardar: vi.fn() },
        },
      ],
    });
    TestBed.inject(Reloj).fijar(MIE_10_00);
  });

  it('Admin en modo local: ve «Usuarios» en el menú y entra a la pantalla', async () => {
    await iniciar(USUARIO_ADMIN);
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(enlaces()).toContain('Usuarios');

    await harness.navigateByUrl('/usuarios');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el().querySelectorAll('app-usuarios tbody tr')).toHaveLength(3);
    });
    expect(TestBed.inject(Router).url).toBe('/usuarios');
    expect(el().querySelector('h1')?.textContent?.trim()).toBe('Usuarios');
    expect(el().querySelector('.crumbs')?.textContent?.trim()).toBe('Administración / Usuarios');
    expect(el().querySelector('.view-desc')?.textContent?.trim()).toBeTruthy();
    const activos = Array.from(el().querySelectorAll('.nav a[aria-current="page"]')).map((a) => a.textContent?.trim());
    expect(activos).toEqual(['Usuarios']);
    expect(el().querySelector('app-kpis-cabecera')).toBeNull();
  });

  it.each([
    ['Editor', USUARIO_EDITOR],
    ['Lector', USUARIO_LECTOR],
  ])('%s: no ve «Usuarios» en el menú y, por la URL, vuelve al inicio sin llamar a la API', async (_rol, usuario) => {
    await iniciar(usuario);
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(enlaces()).not.toContain('Usuarios');
    await harness.navigateByUrl('/usuarios');
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/restricciones');
    expect(el().querySelector('app-usuarios')).toBeNull();
    expect(usuariosApi.listar).not.toHaveBeenCalled();
  });

  it('modo entra: ni el Admin ve la entrada ni puede entrar por la URL', async () => {
    await iniciar(USUARIO_ADMIN, { ...CONFIG_LOCAL, authMode: 'entra' });
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(enlaces()).toContain('Catálogo de variables');
    expect(enlaces()).not.toContain('Usuarios');
    await harness.navigateByUrl('/usuarios');
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/restricciones');
    expect(usuariosApi.listar).not.toHaveBeenCalled();
  });
});

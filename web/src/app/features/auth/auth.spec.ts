import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { USUARIOS_DEMO } from '@originacion/contracts';
import { AuthFake, PROVIDERS_AUTH_FAKE } from '../../core/auth/auth.testing';
import { LoginDev } from './login-dev/login-dev';
import { SesionCerrada } from './sesion-cerrada/sesion-cerrada';

describe('pantallas de sesión', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([
          { path: 'login-dev', component: LoginDev },
          { path: 'sesion-cerrada', component: SesionCerrada },
          { path: '', pathMatch: 'full', component: SesionCerrada },
        ]),
        ...PROVIDERS_AUTH_FAKE,
      ],
    });
  });

  it('/login-dev lista los 4 usuarios de demo con su rol', async () => {
    const harness = await RouterTestingHarness.create('/login-dev');
    const el = harness.routeNativeElement as HTMLElement;
    const filas = Array.from(el.querySelectorAll('.usuario'));
    expect(filas).toHaveLength(4);
    USUARIOS_DEMO.forEach((u, i) => {
      expect(filas[i]?.textContent).toContain(u.nombre);
      expect(filas[i]?.textContent).toContain(u.rol);
    });
  });

  it('al elegir un usuario inicia sesión con su correo y entra a la aplicación', async () => {
    const harness = await RouterTestingHarness.create('/login-dev');
    const auth = TestBed.inject(AuthFake);
    const iniciar = vi.spyOn(auth, 'iniciarSesion');
    const el = harness.routeNativeElement as HTMLElement;
    el.querySelectorAll<HTMLButtonElement>('.usuario')[3]?.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
    expect(iniciar).toHaveBeenCalledWith('carla.munoz@demo.local');
  });

  it('si el ingreso falla, muestra el error y se queda en el login', async () => {
    const harness = await RouterTestingHarness.create('/login-dev');
    vi.spyOn(TestBed.inject(AuthFake), 'iniciarSesion').mockRejectedValue(new Error('falló'));
    const el = harness.routeNativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.usuario')?.click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el.querySelector('.error')).not.toBeNull();
    });
    expect(TestBed.inject(Router).url).toBe('/login-dev');
  });

  it('/sesion-cerrada muestra el texto del prototipo y un botón para volver a ingresar', async () => {
    const harness = await RouterTestingHarness.create('/sesion-cerrada');
    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toBe('Sesión cerrada');
    expect(el.querySelector('p')?.textContent).toBe('Cerraste sesión en la gestión de filtros de Originación.');
    const boton = el.querySelector<HTMLButtonElement>('button');
    expect(boton?.textContent?.trim()).toBe('Volver a ingresar');
    boton?.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
  });
});

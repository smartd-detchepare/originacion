import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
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

  const abrir = async () => {
    const harness = await RouterTestingHarness.create('/login-dev');
    const el = harness.routeNativeElement as HTMLElement;
    const iniciar = vi.spyOn(TestBed.inject(AuthFake), 'iniciarSesion');
    const pasoDos = () => {
      el.querySelector<HTMLButtonElement>('.btn-ms')?.click();
      harness.detectChanges();
    };
    const enviar = (correo: string) => {
      const campo = el.querySelector<HTMLInputElement>('#correo-ms');
      campo!.value = correo;
      campo!.dispatchEvent(new Event('input'));
      harness.detectChanges();
      el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    };
    return { harness, el, iniciar, pasoDos, enviar };
  };

  it('/login-dev muestra el botón de Microsoft y la nota de simulación, sin listar usuarios', async () => {
    const { el } = await abrir();
    expect(el.querySelector('.btn-ms')?.textContent).toContain('Iniciar sesión con Microsoft');
    expect(el.querySelectorAll('.usuario')).toHaveLength(0);
    expect(el.textContent).toContain('Simulación de Microsoft Entra ID · solo para desarrollo');
  });

  it('el botón lleva al paso 2 y «Atrás» vuelve al paso 1', async () => {
    const { harness, el, pasoDos } = await abrir();
    pasoDos();
    expect(el.querySelector('h1')?.textContent).toBe('Iniciar sesión');
    expect(el.querySelector('#correo-ms')).not.toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('#correo-ms')));
    expect(el.textContent).toContain('Simulación de Microsoft Entra ID · solo para desarrollo');
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.trim() === 'Atrás')
      ?.click();
    harness.detectChanges();
    expect(el.querySelector('.btn-ms')).not.toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('.btn-ms')));
  });

  it('un correo válido inicia sesión y entra a la aplicación', async () => {
    const { el, iniciar, pasoDos, enviar } = await abrir();
    pasoDos();
    enviar('carla.munoz@demo.local');
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
    expect(iniciar).toHaveBeenCalledWith('carla.munoz@demo.local');
    expect(el).toBeTruthy();
  });

  it('un correo con formato inválido no llama a la API y muestra el aviso', async () => {
    const { harness, el, iniciar, pasoDos, enviar } = await abrir();
    pasoDos();
    enviar('no-es-correo');
    harness.detectChanges();
    expect(iniciar).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('correo válido');
  });

  it('si la API responde 400, muestra «Este correo no está registrado.» y se queda en el login', async () => {
    const { harness, el, iniciar, pasoDos, enviar } = await abrir();
    iniciar.mockRejectedValue(new HttpErrorResponse({ status: 400 }));
    pasoDos();
    enviar('nadie@demo.local');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el.querySelector('[role="alert"]')?.textContent).toContain('Este correo no está registrado.');
    });
    expect(TestBed.inject(Router).url).toBe('/login-dev');
  });

  it('si falla por otra causa, muestra el mensaje de API no disponible', async () => {
    const { harness, el, iniciar, pasoDos, enviar } = await abrir();
    iniciar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    pasoDos();
    enviar('pedro.soto@demo.local');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el.querySelector('[role="alert"]')?.textContent).toContain('Revisa que la API esté en ejecución');
    });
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

import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Component } from '@angular/core';
import { ConfigRuntime } from '../config/config-runtime';
import { authGuard, loginDevGuard } from './auth.guard';
import { AuthFake, CONFIG_LOCAL, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR } from './auth.testing';

@Component({ template: 'login' })
class Login {}
@Component({ template: 'privado' })
class Privado {}

describe('guards de sesión', () => {
  let auth: AuthFake;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([
          { path: 'login-dev', component: Login, canActivate: [loginDevGuard] },
          { path: 'privado', component: Privado, canActivate: [authGuard] },
          { path: '', pathMatch: 'full', component: Privado, canActivate: [authGuard] },
        ]),
        ...PROVIDERS_AUTH_FAKE,
      ],
    });
    TestBed.inject(ConfigRuntime).fijar(CONFIG_LOCAL);
    auth = TestBed.inject(AuthFake);
    auth.destinoSinSesion = TestBed.inject(Router).parseUrl('/login-dev');
    harness = await RouterTestingHarness.create();
  });

  it('authGuard: sin sesión redirige a /login-dev', async () => {
    await harness.navigateByUrl('/privado');
    expect(TestBed.inject(Router).url).toBe('/login-dev');
  });

  it('authGuard: con sesión deja pasar', async () => {
    auth.fijarUsuario(USUARIO_EDITOR);
    await harness.navigateByUrl('/privado');
    expect(TestBed.inject(Router).url).toBe('/privado');
  });

  it('authGuard: si el proveedor redirige por su cuenta (Entra), bloquea la navegación', async () => {
    auth.destinoSinSesion = false;
    await harness.navigateByUrl('/privado');
    expect(TestBed.inject(Router).url).not.toBe('/privado');
  });

  it('loginDevGuard: con sesión abierta manda al inicio', async () => {
    auth.fijarUsuario(USUARIO_EDITOR);
    await harness.navigateByUrl('/login-dev');
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('loginDevGuard: en modo Entra /login-dev no existe', async () => {
    TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_LOCAL, authMode: 'entra', clientId: 'c', tenantId: 't' });
    auth.destinoSinSesion = false;
    await harness.navigateByUrl('/login-dev');
    expect(TestBed.inject(Router).url).not.toBe('/login-dev');
  });
});

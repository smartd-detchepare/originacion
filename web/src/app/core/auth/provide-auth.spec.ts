import { provideHttpClient } from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfigRuntime } from '../config/config-runtime';
import { AuthService } from './auth.service';
import { CONFIG_LOCAL } from './auth.testing';
import { DevAuthService } from './dev-auth.service';
import { prepararAuth, provideAuth } from './provide-auth';

const CONFIG_ENTRA = {
  ...CONFIG_LOCAL,
  authMode: 'entra' as const,
  clientId: '11111111-1111-1111-1111-111111111111',
  tenantId: '22222222-2222-2222-2222-222222222222',
  scope: 'api://11111111-1111-1111-1111-111111111111/access_as_user',
};

describe('selección de AuthService por authMode', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([]), ...provideAuth()] });
  });

  const preparar = () => runInInjectionContext(TestBed.inject(Injector), prepararAuth);

  it('local: usa DevAuthService', async () => {
    TestBed.inject(ConfigRuntime).fijar(CONFIG_LOCAL);
    await preparar();
    expect(TestBed.inject(AuthService)).toBeInstanceOf(DevAuthService);
  });

  it('entra: usa MsalAuthService (cargado bajo demanda) y no toca la red al construirse', async () => {
    TestBed.inject(ConfigRuntime).fijar(CONFIG_ENTRA);
    await preparar();
    const { MsalAuthService } = await import('./msal-auth.service');
    const auth = TestBed.inject(AuthService);
    expect(auth).toBeInstanceOf(MsalAuthService);
    expect(auth.usuario()).toBeNull();
    expect(auth.puedeEditar()).toBe(false);
  });

  it('entra sin clientId o tenantId falla con un mensaje claro', async () => {
    TestBed.inject(ConfigRuntime).fijar({ ...CONFIG_ENTRA, clientId: '' });
    await expect(preparar()).rejects.toThrow('clientId');
  });
});

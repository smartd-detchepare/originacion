import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { appConfig } from './app.config';
import { CONFIG_LOCAL } from './core/auth/auth.testing';

// Reproduce el arranque real (providers de app.config) con /config.json respondido tarde.
describe('arranque de la aplicación', () => {
  beforeEach(() => sessionStorage.clear());

  it('no crea AuthService antes de cargar /config.json y, sin sesión, termina en /login-dev', async () => {
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const iniciado = TestBed.inject(ApplicationInitStatus).donePromise;

    const config = http.expectOne('/config.json');
    // La respuesta llega tarde: mientras tanto nada debe haber pedido el modo de acceso.
    await new Promise((r) => setTimeout(r, 20));
    config.flush(CONFIG_LOCAL);
    await expect(iniciado).resolves.toBeUndefined();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/restricciones');
    expect(router.url).toBe('/login-dev');
    http.verify();
  });
});

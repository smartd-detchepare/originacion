import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CONFIG_LOCAL } from '../auth/auth.testing';
import { Features } from '../shell/features';
import { ConfigRuntime } from './config-runtime';

describe('ConfigRuntime', () => {
  let http: HttpTestingController;
  let config: ConfigRuntime;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    config = TestBed.inject(ConfigRuntime);
  });

  afterEach(() => http.verify());

  it('carga /config.json y lo valida con el esquema de contracts', async () => {
    const promesa = config.cargar();
    const req = http.expectOne('/config.json');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ ...CONFIG_LOCAL, features: { excepciones: true }, pollMs: 1500 });
    await promesa;
    expect(config.authMode()).toBe('local');
    expect(config.pollMs()).toBe(1500);
    expect(config.feature('excepciones')).toBe(true);
    expect(config.feature('inexistente')).toBe(false);
  });

  it('rechaza una configuración inválida', async () => {
    const promesa = config.cargar();
    http.expectOne('/config.json').flush({ ...CONFIG_LOCAL, authMode: 'otro' });
    await expect(promesa).rejects.toBeDefined();
    expect(config.cargada()).toBe(false);
  });

  it('el flag del shell sigue a features.excepciones', () => {
    const features = TestBed.inject(Features);
    config.fijar(CONFIG_LOCAL);
    expect(features.excepciones()).toBe(false);
    config.fijar({ ...CONFIG_LOCAL, features: { excepciones: true } });
    expect(features.excepciones()).toBe(true);
  });

  it('pedir el modo antes de cargar es un error claro', () => {
    expect(() => config.authMode()).toThrow('todavía no se cargó');
  });
});

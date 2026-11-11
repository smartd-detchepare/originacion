import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR } from '../core/auth/auth.testing';
import { AvisoSalida } from './aviso-salida';
import { ConfiguracionApi } from './configuracion.api';
import { ConfiguracionStore } from './configuracion.store';
import { respuestaDemo } from './configuracion.testing';
import { ExcepcionesStore } from './excepciones.store';

describe('AvisoSalida (beforeunload)', () => {
  let aviso: AvisoSalida;
  let store: ConfiguracionStore;
  let auth: AuthFake;

  /** Dispara `beforeunload` y dice si el navegador mostraría el aviso. */
  function salir(): boolean {
    const evento = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(evento);
    return evento.defaultPrevented;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        ...PROVIDERS_AUTH_FAKE,
        { provide: ConfiguracionApi, useValue: { leer: () => Promise.resolve(respuestaDemo()) } },
      ],
    });
    auth = TestBed.inject(AuthFake);
    auth.fijarUsuario(USUARIO_EDITOR);
    store = TestBed.inject(ConfiguracionStore);
    aviso = TestBed.inject(AvisoSalida);
    await store.cargar();
  });

  afterEach(() => aviso.desactivar());

  it('avisa solo si hay cambios sin guardar', () => {
    aviso.activar();
    expect(salir()).toBe(false);
    store.aplicar('r_renta_min', { on: true, value: 2500000 });
    expect(salir()).toBe(true);
    store.descartar();
    expect(salir()).toBe(false);
  });

  it('también avisa con cambios sin guardar en las excepciones por RUT', () => {
    aviso.activar();
    const excepciones = TestBed.inject(ExcepcionesStore);
    excepciones.agregar(['12345678-5'], { tipo: 'SIEMPRE', motivo: 'x', vigenteHasta: null });
    expect(salir()).toBe(true);
    excepciones.descartar();
    expect(salir()).toBe(false);
  });

  it('el listener se registra una sola vez aunque se active varias veces', () => {
    const espiar = vi.spyOn(window, 'addEventListener');
    aviso.activar();
    aviso.activar();
    expect(espiar.mock.calls.filter(([tipo]) => tipo === 'beforeunload')).toHaveLength(1);
  });

  it('se limpia al desactivar y no avisa sin sesión', () => {
    aviso.activar();
    store.aplicar('r_renta_min', { on: true, value: 2500000 });
    auth.fijarUsuario(null);
    expect(salir()).toBe(false);
    auth.fijarUsuario(USUARIO_EDITOR);
    expect(salir()).toBe(true);
    aviso.desactivar();
    expect(salir()).toBe(false);
  });
});

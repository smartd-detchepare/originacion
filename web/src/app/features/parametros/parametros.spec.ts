import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { conVersion } from '../../state/configuracion.testing';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../../core/auth/auth.testing';
import { Reloj } from '../../shared/reloj/reloj';
import { textoVisible } from '../../shared/texto-prueba';
import { ConfiguracionApi } from '../../state/configuracion.api';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { Parametros } from './parametros';
import { MIE_10_00, MIE_23_30, PROCESO, respuestaParametros } from './parametros.testing';

describe('Parametros (pantalla)', () => {
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  let store: ConfiguracionStore;
  let auth: AuthFake;
  let reloj: Reloj;
  let fixture: ComponentFixture<Parametros>;
  let el: HTMLElement;

  const limpio = textoVisible;
  async function crear(usuario = USUARIO_EDITOR, respuesta = respuestaParametros()) {
    api.leer.mockResolvedValue(respuesta);
    auth.fijarUsuario(usuario);
    await store.cargar();
    fixture = TestBed.createComponent(Parametros);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }
  const tarjeta = (id: string) => el.querySelector(`[data-item="${id}"]`) as HTMLElement;

  beforeEach(() => {
    api.leer.mockReset();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ConfiguracionApi, useValue: api }],
    });
    auth = TestBed.inject(AuthFake);
    store = TestBed.inject(ConfiguracionStore);
    reloj = TestBed.inject(Reloj);
    reloj.fijar(MIE_10_00);
  });

  it('no dibuja tarjetas mientras la configuración no se ha cargado', async () => {
    fixture = TestBed.createComponent(Parametros);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(el.querySelectorAll('.card').length).toBe(0);
  });

  it('muestra la detención del proceso y los tres parámetros, en ese orden', async () => {
    await crear();
    expect(Array.from(el.querySelectorAll('.card-title')).map((t) => limpio(t))).toEqual([
      'Detención del proceso',
      'Proceso full hasta',
      'Horario bloqueado para iniciar',
      'Bloqueo de edición del mantenedor',
    ]);
  });

  it('con el proceso detenido se atenúan las tarjetas de parámetros pero no la del proceso (se reactiva desde la topbar)', async () => {
    await crear(USUARIO_EDITOR, respuestaParametros(conVersion(PROCESO, 4, { activo: false, hasta: null })));
    for (const id of ['p_full', 'p_ventana', 'p_bloqueo']) {
      expect(tarjeta(id).closest('.lista-detenida')).not.toBeNull();
    }
    expect(tarjeta('proceso').closest('.lista-detenida')).toBeNull();

    store.aplicarSync([conVersion(PROCESO, 5, { activo: true, hasta: null })]);
    await fixture.whenStable();
    expect(el.querySelector('.lista-detenida')).toBeNull();
  });

  it('la tarjeta del proceso muestra ACTIVO o DETENIDO hasta la fecha / indefinidamente', async () => {
    await crear();
    expect(limpio(tarjeta('proceso').querySelector('.status-pill'))).toBe('ACTIVO');
    expect(tarjeta('proceso').querySelector('.status-pill')?.classList.contains('on')).toBe(true);
    expect(limpio(tarjeta('proceso').querySelector('.value-row'))).toBe('Estado actual ACTIVO');

    const hasta = conVersion(PROCESO, 4, { activo: false, hasta: '2026-07-20' });
    await crear(USUARIO_EDITOR, respuestaParametros(hasta));
    expect(limpio(tarjeta('proceso').querySelector('.status-pill'))).toBe('DETENIDO HASTA EL 20-07-2026');
    expect(tarjeta('proceso').querySelector('.status-pill')?.classList.contains('off')).toBe(true);

    const indefinido = conVersion(PROCESO, 5, { activo: false, hasta: null });
    await crear(USUARIO_EDITOR, respuestaParametros(indefinido));
    expect(limpio(tarjeta('proceso').querySelector('.status-pill'))).toBe('DETENIDO INDEFINIDAMENTE');
  });

  it('una detención hasta una fecha ya pasada se muestra como ACTIVO', async () => {
    const vencida = conVersion(PROCESO, 4, { activo: false, hasta: '2026-07-14' });
    await crear(USUARIO_EDITOR, respuestaParametros(vencida));
    expect(limpio(tarjeta('proceso').querySelector('.status-pill'))).toBe('ACTIVO');
  });

  it('p_full vigente muestra la etiqueta; cuando el reloj avanza a otro día pasa a "Vencida"', async () => {
    await crear();
    expect(limpio(tarjeta('p_full').querySelector('.tag'))).toBe('Vigente: hoy se ejecuta FULL');
    reloj.fijar(Date.parse('2026-07-25T14:00:00.000Z'));
    await fixture.whenStable();
    expect(limpio(tarjeta('p_full').querySelector('.tag'))).toBe('Vencida: se usan novedades');
  });

  it('el bloqueo muestra el texto de la ventana y el estado "Ahora" según el reloj', async () => {
    await crear();
    const bloqueo = tarjeta('p_bloqueo');
    expect(limpio(bloqueo.querySelector('.value-row'))).toBe('Bloqueado 23:00 a 04:00 del día siguiente · 5 h');
    expect(limpio(bloqueo.querySelector('.lock-now'))).toBe('Ahora: edición habilitada. Próximo bloqueo a las 23:00.');
    reloj.fijar(MIE_23_30);
    await fixture.whenStable();
    expect(limpio(bloqueo.querySelector('.lock-now'))).toBe('Ahora: bloqueado hasta las 04:00.');
  });

  it('editar un control llama a store.aplicar y marca la tarjeta con cambios', async () => {
    await crear();
    const aplicar = vi.spyOn(store, 'aplicar');
    const fecha = tarjeta('p_full').querySelector('input[type="date"]') as HTMLInputElement;
    fecha.value = '2026-08-01';
    fecha.dispatchEvent(new Event('change', { bubbles: true }));
    expect(aplicar).toHaveBeenCalledWith('p_full', { value: '2026-08-01' });
    await fixture.whenStable();
    expect(store.dirtyIds()).toEqual(['p_full']);
    expect(tarjeta('p_full').classList.contains('dirty')).toBe(true);
    expect(tarjeta('p_ventana').classList.contains('dirty')).toBe(false);

    const desde = tarjeta('p_bloqueo').querySelector('select') as HTMLSelectElement;
    desde.value = '22';
    desde.dispatchEvent(new Event('change', { bubbles: true }));
    expect(aplicar).toHaveBeenCalledWith('p_bloqueo', { value: [22, 4] });
    await fixture.whenStable();
    expect(store.cambiosPorSeccion().parametros).toBe(2);
  });

  it('el estado "Ahora" sigue el horario guardado mientras se edita la ventana', async () => {
    await crear();
    reloj.fijar(MIE_23_30);
    const desde = tarjeta('p_bloqueo').querySelector('select') as HTMLSelectElement;
    desde.value = '9';
    desde.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    expect(limpio(tarjeta('p_bloqueo').querySelector('.value-row'))).toBe(
      'Bloqueado 09:00 a 04:00 del día siguiente · 19 h',
    );
    expect(limpio(tarjeta('p_bloqueo').querySelector('.lock-now'))).toBe('Ahora: bloqueado hasta las 04:00.');
  });

  it('la información técnica de cada tarjeta lista campos, tipo y última modificación', async () => {
    await crear();
    const filas = (id: string) =>
      Array.from(tarjeta(id).querySelectorAll('.info-pop dl > div')).map((f) => [
        f.querySelector('dt')?.textContent?.trim(),
        limpio(f.querySelector('dd')),
      ]);
    expect(filas('p_bloqueo')).toEqual([
      ['Campos en base de datos', 'edit-lock-start edit-lock-end'],
      ['Tipo de control', 'Horario (puede cruzar medianoche)'],
      ['Última modificación', 'v3 · Ana Rojas · 10-07 10:00'],
    ]);
    expect(filas('p_full')[1]).toEqual(['Tipo de control', 'Fecha']);
    expect(filas('p_ventana')[1]).toEqual(['Tipo de control', 'Between']);
    expect(filas('proceso')).toEqual([
      ['Campo en base de datos', 'risk-start'],
      ['Tipo de control', 'Fecha (switch de estado)'],
      ['Última modificación', 'v3 · Ana Rojas · 11-07 05:30'],
    ]);
  });

  it('el Lector ve todo con los controles deshabilitados y no puede editar', async () => {
    await crear(USUARIO_LECTOR);
    const controles = Array.from(
      el.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
        'app-tarjeta-parametro input, app-tarjeta-parametro select, app-tarjeta-parametro button',
      ),
    ).filter((c) => !c.closest('ui-info-pop'));
    expect(controles.length).toBe(5);
    expect(controles.every((c) => c.disabled)).toBe(true);
    store.aplicar('p_full', { value: '2026-08-01' });
    expect(store.dirtyIds()).toEqual([]);
  });
});

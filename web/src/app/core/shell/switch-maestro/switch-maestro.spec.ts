import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { GuardarCambios } from '@originacion/contracts';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../../auth/auth.testing';
import { Reloj } from '../../../shared/reloj/reloj';
import { textoVisible } from '../../../shared/texto-prueba';
import { ToastService } from '../../../shared/toast/toast.service';
import { ConfiguracionApi, ErrorGuardar } from '../../../state/configuracion.api';
import { ConfiguracionStore } from '../../../state/configuracion.store';
import { conVersion, PROCESO, respuestaDemo } from '../../../state/configuracion.testing';
import { ProcesoMaestro } from '../proceso-maestro/proceso-maestro';
import { SwitchMaestro } from './switch-maestro';

const MIE_10_00 = Date.parse('2026-07-15T14:00:00.000Z');
const LOTE_ID = '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c11';
const XSS = '<img src=x onerror="window.__xss = true">';

describe('SwitchMaestro (detener y reactivar el proceso)', () => {
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  const loteEnviado = (): GuardarCambios => api.guardar.mock.calls[0]?.[0];
  let store: ConfiguracionStore;
  let auth: AuthFake;
  let fixture: ComponentFixture<SwitchMaestro>;
  let el: HTMLElement;

  const entrada = () => el.querySelector('input[role="switch"]') as HTMLInputElement;
  const pastilla = () => textoVisible(el.querySelector('.status-pill'));
  const modal = () => document.querySelector('ui-modal') as HTMLElement | null;
  const botonModal = (texto: string) =>
    Array.from(modal()?.querySelectorAll('button') ?? []).find((b) => b.textContent?.trim() === texto);
  const toasts = () =>
    TestBed.inject(ToastService)
      .toasts()
      .map((t) => t.mensaje);

  async function esperarModal(titulo: string) {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(modal()?.querySelector('h3')?.textContent).toBe(titulo);
    });
  }
  async function cerrarModal(texto: string) {
    botonModal(texto)?.click();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(modal()).toBeNull();
    });
    await fixture.whenStable();
  }
  /** Espera a que termine el flujo completo (guardado, avisos y reposición del switch). */
  async function esperarFin() {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(TestBed.inject(ProcesoMaestro).habilitado()).toBe(true);
    });
    await fixture.whenStable();
  }
  function escribirComentario(texto: string) {
    const area = modal()?.querySelector('textarea') as HTMLTextAreaElement;
    area.value = texto;
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function crear(usuario = USUARIO_EDITOR, proceso = PROCESO) {
    api.leer.mockResolvedValue(respuestaDemo({ items: [proceso] }));
    auth.fijarUsuario(usuario);
    await store.cargar();
    fixture = TestBed.createComponent(SwitchMaestro);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }
  const detenido = (hasta: string | null, version = 4) => conVersion(PROCESO, version, { activo: false, hasta });

  beforeEach(() => {
    api.leer.mockReset();
    api.guardar.mockReset();
    (window as unknown as { __xss?: boolean }).__xss = false;
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ConfiguracionApi, useValue: api }],
    });
    auth = TestBed.inject(AuthFake);
    store = TestBed.inject(ConfiguracionStore);
    TestBed.inject(Reloj).fijar(MIE_10_00);
  });

  afterEach(() => TestBed.inject(Dialog).closeAll());

  describe('permisos y estado', () => {
    it('Editor: switch habilitado y encendido, pastilla ACTIVO', async () => {
      await crear();
      expect(entrada().disabled).toBe(false);
      expect(entrada().checked).toBe(true);
      expect(entrada().getAttribute('aria-label')).toBe('Estado del proceso diario de ofertas');
      expect(pastilla()).toBe('ACTIVO');
    });

    it('Lector: el switch se muestra (no oculto) pero deshabilitado, y no abre el modal', async () => {
      await crear(USUARIO_LECTOR);
      expect(el.querySelector('.master')).not.toBeNull();
      expect(entrada().disabled).toBe(true);
      entrada().click();
      await fixture.whenStable();
      TestBed.tick();
      expect(modal()).toBeNull();
      expect(api.guardar).not.toHaveBeenCalled();
    });

    it('mientras la configuración no se carga el switch está deshabilitado y la pastilla vacía', async () => {
      auth.fijarUsuario(USUARIO_EDITOR);
      fixture = TestBed.createComponent(SwitchMaestro);
      el = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
      expect(entrada().disabled).toBe(true);
      expect(pastilla()).toBe('');
    });

    it('detenido hasta una fecha: pastilla DETENIDO con calendario que dice la fecha; indefinido: sin calendario', async () => {
      await crear(USUARIO_EDITOR, detenido('2026-07-20'));
      expect(entrada().checked).toBe(false);
      expect(pastilla()).toBe('DETENIDO');
      const cal = el.querySelector('.cal') as HTMLElement;
      expect(cal.getAttribute('aria-label')).toBe('Detenido hasta el 20-07-2026');
      expect(cal.getAttribute('data-tip')).toBe('Detenido hasta el 20-07-2026');
      expect(el.querySelector('.master')?.classList.contains('off')).toBe(true);

      await crear(USUARIO_EDITOR, detenido(null));
      expect(pastilla()).toBe('DETENIDO');
      expect(el.querySelector('.cal')).toBeNull();
    });

    it('una detención hasta una fecha ya pasada cuenta como activa', async () => {
      await crear(USUARIO_EDITOR, detenido('2026-07-10'));
      expect(pastilla()).toBe('ACTIVO');
      expect(entrada().checked).toBe(true);
    });
  });

  describe('detener', () => {
    it('el modal ofrece solo hasta una fecha (mañana por omisión, entre hoy y hoy + 7 días), con comentario', async () => {
      await crear();
      entrada().click();
      await esperarModal('Detener proceso');
      // Como el prototipo, el switch vuelve a su posición mientras el modal espera la confirmación
      await vi.waitFor(() => {
        TestBed.tick();
        expect(entrada().checked).toBe(true);
      });
      expect(textoVisible(modal())).toContain('No se generarán nuevas ofertas');
      expect(textoVisible(modal())).toContain('Máximo 7 días. Al pasar la fecha el proceso se reactiva solo.');
      expect(textoVisible(modal())).not.toContain('Indefinidamente');
      expect(modal()?.querySelector('input[value="indef"]')).toBeNull();
      const fecha = modal()?.querySelector('input[type="date"]') as HTMLInputElement;
      expect(fecha.value).toBe('2026-07-16');
      expect(fecha.min).toBe('2026-07-15');
      expect(fecha.max).toBe('2026-07-22');
      expect(modal()?.querySelector('textarea')).not.toBeNull();
      expect(botonModal('Detener')?.classList.contains('danger')).toBe(true);

      await cerrarModal('Cancelar');
      await esperarFin();
    });

    it('hasta una fecha: guarda de inmediato solo el ítem proceso con su versión y deja el estado detenido', async () => {
      await crear();
      api.guardar.mockResolvedValue({ items: [detenido('2026-07-22')], configVersion: 11, loteId: LOTE_ID });
      entrada().click();
      await esperarModal('Detener proceso');
      const fecha = modal()?.querySelector('input[type="date"]') as HTMLInputElement;
      fecha.value = '2026-07-22';
      fecha.dispatchEvent(new Event('input', { bubbles: true }));
      escribirComentario('mantención del tablón');
      await cerrarModal('Detener');
      await esperarFin();

      expect(api.guardar).toHaveBeenCalledTimes(1);
      expect(loteEnviado()).toEqual({
        comentario: 'mantención del tablón',
        cambios: [{ id: 'proceso', version: PROCESO.version, data: { activo: false, hasta: '2026-07-22' } }],
      });
      expect(store.base()['proceso']).toMatchObject({ version: 4, data: { activo: false, hasta: '2026-07-22' } });
      expect(store.draft()['proceso']).toEqual({ activo: false, hasta: '2026-07-22' });
      expect(entrada().checked).toBe(false);
      expect(pastilla()).toBe('DETENIDO');
      expect(toasts()).toEqual(['Proceso detenido hasta el 22-07-2026']);
    });

    it('una fecha posterior a hoy + 7 días se recorta al máximo', async () => {
      await crear();
      api.guardar.mockResolvedValue({ items: [detenido('2026-07-22')], configVersion: 11, loteId: LOTE_ID });
      entrada().click();
      await esperarModal('Detener proceso');
      const fecha = modal()?.querySelector('input[type="date"]') as HTMLInputElement;
      fecha.value = '2026-08-30';
      fecha.dispatchEvent(new Event('input', { bubbles: true }));
      await cerrarModal('Detener');
      await esperarFin();
      expect(loteEnviado().cambios[0]?.data).toEqual({ activo: false, hasta: '2026-07-22' });
      expect(toasts()).toEqual(['Proceso detenido hasta el 22-07-2026']);
    });

    it('una fecha anterior a hoy o vacía se toma como hasta hoy', async () => {
      await crear();
      api.guardar.mockResolvedValue({ items: [detenido('2026-07-15')], configVersion: 11, loteId: LOTE_ID });
      entrada().click();
      await esperarModal('Detener proceso');
      const fecha = modal()?.querySelector('input[type="date"]') as HTMLInputElement;
      fecha.value = '';
      fecha.dispatchEvent(new Event('input', { bubbles: true }));
      await cerrarModal('Detener');
      await esperarFin();
      expect(loteEnviado().cambios[0]?.data).toEqual({ activo: false, hasta: '2026-07-15' });
    });

    it('cancelar no guarda y el switch vuelve a su posición', async () => {
      await crear();
      entrada().click();
      await esperarModal('Detener proceso');
      await cerrarModal('Cancelar');
      await esperarFin();
      expect(api.guardar).not.toHaveBeenCalled();
      expect(entrada().checked).toBe(true);
      expect(pastilla()).toBe('ACTIVO');
    });

    it('un comentario con HTML se envía tal cual a la API y no se inyecta en la página', async () => {
      await crear();
      api.guardar.mockResolvedValue({ items: [detenido('2026-07-16')], configVersion: 11, loteId: LOTE_ID });
      entrada().click();
      await esperarModal('Detener proceso');
      escribirComentario(XSS);
      await cerrarModal('Detener');
      await esperarFin();
      expect(loteEnviado().comentario).toBe(XSS);
      expect(document.querySelector('img')).toBeNull();
      expect((window as unknown as { __xss?: boolean }).__xss).toBe(false);
    });

    it('envía la versión que el usuario veía al abrir el modal, aunque el sondeo traiga otra mientras tanto', async () => {
      await crear();
      api.guardar.mockRejectedValue(new Error('no importa'));
      entrada().click();
      await esperarModal('Detener proceso');
      store.aplicarSync([conVersion(PROCESO, 5, { activo: false, hasta: null })]);
      await cerrarModal('Detener');
      await esperarFin();
      expect(loteEnviado().cambios[0]?.version).toBe(PROCESO.version);
    });
  });

  describe('reactivar', () => {
    it('pide confirmación breve y guarda {activo: true, hasta: null}', async () => {
      await crear(USUARIO_EDITOR, detenido('2026-07-22'));
      api.guardar.mockResolvedValue({
        items: [conVersion(PROCESO, 5, { activo: true, hasta: null })],
        configVersion: 11,
        loteId: LOTE_ID,
      });
      entrada().click();
      await esperarModal('Reactivar proceso');
      expect(textoVisible(modal())).toContain('El proceso volverá a ejecutarse en su próximo horario');
      expect(modal()?.querySelector('input[type="date"]')).toBeNull();
      expect(botonModal('Reactivar')?.classList.contains('danger')).toBe(false);
      await cerrarModal('Reactivar');
      await esperarFin();

      expect(loteEnviado()).toEqual({
        cambios: [{ id: 'proceso', version: 4, data: { activo: true, hasta: null } }],
      });
      expect(entrada().checked).toBe(true);
      expect(pastilla()).toBe('ACTIVO');
      expect(toasts()).toEqual(['Proceso reactivado']);
    });
  });

  describe('409: el estado del proceso cambió', () => {
    const conflicto = (porNombre: string, data: { activo: boolean; hasta: string | null }) =>
      new ErrorGuardar(409, {
        code: 'CONFLICTO',
        conflictos: [
          {
            id: 'proceso',
            servidor: {
              data,
              version: 6,
              por: 'luis.perez@demo.local',
              porNombre,
              en: '2026-07-15T13:59:30.000Z',
            },
          },
        ],
      });

    it('avisa quién lo cambió y el estado actual, recarga el estado remoto y deja la interfaz coherente', async () => {
      await crear();
      api.guardar.mockRejectedValue(conflicto('Luis Pérez', { activo: false, hasta: null }));
      entrada().click();
      await esperarModal('Detener proceso');
      await cerrarModal('Detener');
      await esperarModal('El estado del proceso cambió');

      const texto = modal()?.querySelector('p')?.textContent ?? '';
      expect(texto).toContain('Luis Pérez modificó el estado hace unos segundos.');
      expect(texto).toContain('Estado actual: Detenido indefinidamente.');
      expect(texto).toContain('Revísalo antes de volver a intentarlo.');
      expect(modal()?.querySelector('textarea')).toBeNull();
      expect(botonModal('Cancelar')).toBeUndefined();
      // La interfaz ya refleja el estado remoto mientras el aviso está abierto
      expect(store.base()['proceso']).toMatchObject({ version: 6, porNombre: 'Luis Pérez' });

      await cerrarModal('Entendido');
      expect(entrada().checked).toBe(false);
      expect(pastilla()).toBe('DETENIDO');
      expect(toasts()).toEqual([]);
    });

    it('si el otro ya lo reactivó, el switch queda encendido (no deja la interfaz a medias)', async () => {
      await crear(USUARIO_EDITOR, detenido('2026-07-22'));
      api.guardar.mockRejectedValue(conflicto('Luis Pérez', { activo: true, hasta: null }));
      entrada().click();
      await esperarModal('Reactivar proceso');
      await cerrarModal('Reactivar');
      await esperarModal('El estado del proceso cambió');
      expect(modal()?.querySelector('p')?.textContent).toContain('Estado actual: Activo.');
      await cerrarModal('Entendido');
      expect(entrada().checked).toBe(true);
      expect(pastilla()).toBe('ACTIVO');
    });

    it('escapa los nombres: un nombre con HTML se ve como texto y no se inyecta', async () => {
      await crear();
      api.guardar.mockRejectedValue(conflicto(XSS, { activo: false, hasta: null }));
      entrada().click();
      await esperarModal('Detener proceso');
      await cerrarModal('Detener');
      await esperarModal('El estado del proceso cambió');
      expect(modal()?.querySelector('img')).toBeNull();
      expect(modal()?.querySelector('p')?.textContent).toContain(XSS);
      expect((window as unknown as { __xss?: boolean }).__xss).toBe(false);
      await cerrarModal('Entendido');
    });
  });

  describe('otros errores', () => {
    it('423 muestra el modal "Edición bloqueada" con el horario y deja el estado como estaba', async () => {
      await crear();
      api.guardar.mockRejectedValueOnce(
        new ErrorGuardar(423, { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-07-16T08:00:00.000Z' }),
      );
      entrada().click();
      await esperarModal('Detener proceso');
      await cerrarModal('Detener');
      await esperarModal('Edición bloqueada');
      expect(modal()?.textContent).toContain('Entre las 23:00 y las 04:00');
      await cerrarModal('Entendido');
      await esperarFin();
      expect(toasts()).toEqual([]);
      expect(entrada().checked).toBe(true);
      expect(pastilla()).toBe('ACTIVO');
      expect(store.base()['proceso']).toEqual(PROCESO);
    });
  });
});

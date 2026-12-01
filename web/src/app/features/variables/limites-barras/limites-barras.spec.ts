import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_ADMIN } from '../../../core/auth/auth.testing';
import { textoVisible } from '../../../shared/texto-prueba';
import { ToastService } from '../../../shared/toast/toast.service';
import { ConfiguracionApi, ErrorGuardar } from '../../../state/configuracion.api';
import { ConfiguracionStore } from '../../../state/configuracion.store';
import { AHORA_DEMO, N_CUOTAS, R_MORA, R_RENTA, conVersion } from '../../../state/configuracion.testing';
import { R_CASTIGO, R_EDAD, R_PEP, R_SEMANAL, R_VIGENCIA } from '../../restricciones/restricciones.testing';
import { LimitesBarras } from './limites-barras';

describe('LimitesBarras (pestaña)', () => {
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  let fixture: ComponentFixture<LimitesBarras>;
  let el: HTMLElement;
  let toast: ToastService;
  let store: ConfiguracionStore;

  const items = [R_RENTA, R_VIGENCIA, R_CASTIGO, R_SEMANAL, R_PEP, R_EDAD, R_MORA, N_CUOTAS];
  const filas = () => Array.from(el.querySelectorAll<HTMLElement>('tbody tr'));
  const celdas = (f: HTMLElement) => Array.from(f.querySelectorAll('td')).map((c) => textoVisible(c));
  const mensajes = () => toast.toasts().map((t) => t.mensaje);
  const modal = () => document.querySelector('ui-modal') as HTMLElement | null;
  const botonModal = (texto: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('ui-modal button')).find(
      (b) => b.textContent?.trim() === texto,
    ) as HTMLButtonElement;
  const campos = () => Array.from(modal()?.querySelectorAll<HTMLInputElement>('input[type="number"]') ?? []);
  const erroresModal = () => Array.from(modal()?.querySelectorAll('.form-error') ?? []).map((e) => textoVisible(e));
  async function esperarModal(titulo: string): Promise<void> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(modal()?.querySelector('h3')?.textContent).toBe(titulo);
    });
  }
  function escribir(campo: HTMLInputElement, valor: string): void {
    campo.value = valor;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const editar = (regla: string) =>
    (el.querySelector(`button[aria-label="Editar límites de ${regla}"]`) as HTMLButtonElement).click();

  async function crear(cargada = false) {
    TestBed.inject(AuthFake).fijarUsuario(USUARIO_ADMIN);
    store = TestBed.inject(ConfiguracionStore);
    if (cargada) await store.cargar();
    fixture = TestBed.createComponent(LimitesBarras);
    el = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      TestBed.tick();
      expect(filas().length).toBeGreaterThan(0);
    });
  }

  beforeEach(() => {
    api.leer.mockReset().mockResolvedValue({ items, configVersion: 10, ahora: AHORA_DEMO });
    api.guardar.mockReset();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ConfiguracionApi, useValue: api }],
    });
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => TestBed.inject(Dialog).closeAll());

  it('si el store no está cargado lo carga; lista solo barras de Restricciones (slider y ventanas con monto)', async () => {
    await crear();
    expect(api.leer).toHaveBeenCalledTimes(1);
    expect(filas().map(celdas)).toEqual([
      ['Renta', 'Renta mínima prospecto', 'Renta mínima', '$0', '$5.000.000', '$2.200.000', 'Editar'],
      ['Renta', 'Vigencia de renta ingresada', 'Días de vigencia', '0 días', '180 días', '62 días', 'Editar'],
      [
        'Comportamiento CMF (sistema financiero)',
        'Castigo directo CMF',
        'Monto tolerado',
        '$0',
        '$2.000.000',
        '$0',
        'Editar',
      ],
      [
        'Comportamiento CMF (sistema financiero)',
        'Moroso directo CMF',
        'Monto tolerado',
        '$0',
        '$2.000.000',
        '$0',
        'Editar',
      ],
    ]);
  });

  it('si el store ya está cargado no vuelve a cargar y muestra los límites de la data', async () => {
    api.leer.mockResolvedValue({
      items: [conVersion(R_RENTA, 4, { on: true, value: 2200000, max: 10000000 }), R_CASTIGO],
      configVersion: 10,
      ahora: AHORA_DEMO,
    });
    await crear(true);
    expect(api.leer).toHaveBeenCalledTimes(1);
    expect(celdas(filas()[0] as HTMLElement).slice(3, 5)).toEqual(['$0', '$10.000.000']);
  });

  it('el modal parte con los límites vigentes, con ayuda formateada y título de la barra', async () => {
    await crear();
    editar('Renta mínima prospecto');
    await esperarModal('Límites de Renta mínima');
    expect(textoVisible(modal())).toContain('Renta mínima prospecto');
    expect(textoVisible(modal())).toContain('El valor actual se ajusta si queda fuera');
    expect(campos().map((c) => c.value)).toEqual(['0', '5000000']);
    expect(textoVisible(modal())).toContain('$5.000.000');
    expect(modal()?.querySelector('textarea')).toBeNull();
  });

  it('no cierra con límites inválidos (error bajo el campo) ni sin cambios', async () => {
    await crear();
    editar('Renta mínima prospecto');
    await esperarModal('Límites de Renta mínima');
    botonModal('Guardar').click();
    TestBed.tick();
    expect(erroresModal()).toEqual(['No hay cambios que guardar.']);
    escribir(campos()[1] as HTMLInputElement, '0');
    TestBed.tick();
    expect(erroresModal()).toEqual(['El máximo debe ser mayor que el mínimo']);
    botonModal('Guardar').click();
    TestBed.tick();
    expect(modal()).not.toBeNull();
    escribir(campos()[0] as HTMLInputElement, '10000');
    TestBed.tick();
    expect(erroresModal()).toContain('El mínimo debe ser múltiplo de 50000');
    expect(api.guardar).not.toHaveBeenCalled();
  });

  it('confirmar guarda con guardarLimites, avisa y la fila muestra los límites nuevos', async () => {
    await crear();
    api.guardar.mockResolvedValue({
      items: [conVersion(R_RENTA, 4, { on: true, value: 2200000, max: 10000000 })],
      configVersion: 11,
      loteId: '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c13',
    });
    const espia = vi.spyOn(store, 'guardarLimites');
    editar('Renta mínima prospecto');
    await esperarModal('Límites de Renta mínima');
    escribir(campos()[1] as HTMLInputElement, '10000000');
    TestBed.tick();
    botonModal('Guardar').click();
    await vi.waitFor(() => expect(mensajes()).toEqual(['Límites guardados']));
    expect(espia).toHaveBeenCalledWith('r_renta_min', { min: 0, max: 10000000 });
    TestBed.tick();
    expect(celdas(filas()[0] as HTMLElement).slice(3, 5)).toEqual(['$0', '$10.000.000']);
  });

  it('un 409 avisa y deja la versión del servidor en la lista', async () => {
    await crear();
    api.guardar.mockRejectedValue(
      new ErrorGuardar(409, {
        code: 'CONFLICTO',
        conflictos: [
          {
            id: 'r_renta_min',
            servidor: {
              data: { on: true, value: 2800000 },
              version: 7,
              por: 'luis.perez@demo.local',
              porNombre: 'Luis Pérez',
              en: '2026-07-15T13:59:00.000Z',
            },
          },
        ],
      }),
    );
    editar('Renta mínima prospecto');
    await esperarModal('Límites de Renta mínima');
    escribir(campos()[1] as HTMLInputElement, '10000000');
    TestBed.tick();
    botonModal('Guardar').click();
    await vi.waitFor(() =>
      expect(mensajes()).toEqual([
        'La barra cambió: otro usuario la modificó. Se cargó la versión actual; revisa y vuelve a intentar.',
      ]),
    );
    TestBed.tick();
    expect(celdas(filas()[0] as HTMLElement)[5]).toBe('$2.800.000');
  });

  it('con la barra sucia en Restricciones avisa de inmediato, no abre el modal ni llama a la API', async () => {
    await crear();
    store.aplicar('r_renta_min', { on: true, value: 2500000 });
    editar('Renta mínima prospecto');
    TestBed.tick();
    expect(mensajes()).toEqual([
      'Esta barra tiene cambios sin guardar en Restricciones. Guárdalos o descártalos antes de cambiar sus límites.',
    ]);
    expect(modal()).toBeNull();
    expect(api.guardar).not.toHaveBeenCalled();
  });

  it('los campos del modal enlazan su ayuda o error con aria-describedby y marcan aria-invalid', async () => {
    await crear();
    editar('Renta mínima prospecto');
    await esperarModal('Límites de Renta mínima');
    const max = campos()[1] as HTMLInputElement;
    const desc = () => document.getElementById(max.getAttribute('aria-describedby') ?? '')?.textContent?.trim();
    expect(desc()).toBe('$5.000.000');
    expect(modal()?.querySelector(`label[for="${max.id}"]`)?.textContent?.trim()).toBe('Máximo');
    escribir(max, '0');
    TestBed.tick();
    expect(max.getAttribute('aria-invalid')).toBe('true');
    expect(desc()).toBe('El máximo debe ser mayor que el mínimo');
  });
});

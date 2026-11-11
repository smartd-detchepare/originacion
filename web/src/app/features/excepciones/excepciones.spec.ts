import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Excepcion } from '@originacion/contracts';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../../core/auth/auth.testing';
import { Reloj } from '../../shared/reloj/reloj';
import { textoVisible } from '../../shared/texto-prueba';
import { ToastService } from '../../shared/toast/toast.service';
import { ExcepcionesApi } from '../../state/excepciones.api';
import { ExcepcionesStore } from '../../state/excepciones.store';
import { EX_A, EX_B, EX_C, LISTA_DEMO, RUT_NUEVO, RUT_NUEVO_2 } from '../../state/excepciones.testing';
import { MIE_10_00, MIE_23_30 } from '../../state/configuracion.testing';
import { Excepciones } from './excepciones';

describe('Excepciones (pantalla)', () => {
  const api = { listarTodas: vi.fn(), guardar: vi.fn() };
  let store: ExcepcionesStore;
  let auth: AuthFake;
  let reloj: Reloj;
  let toast: ToastService;
  let fixture: ComponentFixture<Excepciones>;
  let el: HTMLElement;

  const limpio = textoVisible;
  /** Texto tal cual (sin separar los elementos en línea como `limpio`). */
  const plano = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();
  const filas = () => Array.from(el.querySelectorAll<HTMLElement>('tbody tr'));
  const celdas = (fila: HTMLElement) => Array.from(fila.querySelectorAll('td')).map((c) => limpio(c));
  const fila = (rut: string) => el.querySelector<HTMLElement>(`tr[data-rut="${rut}"]`) as HTMLElement;
  const botonFila = (rut: string, texto: string) =>
    Array.from(fila(rut).querySelectorAll('button')).find((b) => b.textContent?.trim() === texto) as HTMLButtonElement;
  const agregarBtn = () => el.querySelector('.ex-add-btn') as HTMLButtonElement;
  const conteo = () => limpio(el.querySelector('.result-count'));
  const mensajes = () => toast.toasts().map((t) => t.mensaje);

  const modal = () => document.querySelector('ui-modal') as HTMLElement | null;
  const botonModal = (texto: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('ui-modal button')).find(
      (b) => b.textContent?.trim() === texto,
    ) as HTMLButtonElement;
  async function esperarModal(titulo: string): Promise<HTMLElement> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(modal()?.querySelector('h3')?.textContent).toBe(titulo);
    });
    return modal() as HTMLElement;
  }
  async function esperarSinModal(): Promise<void> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(modal()).toBeNull();
    });
  }
  /** Escribe en un campo del modal y deja que Angular lo procese. */
  function escribirModal(selector: string, valor: string): void {
    const campo = modal()?.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  }
  async function escribirBusqueda(texto: string) {
    const input = el.querySelector('.search input') as HTMLInputElement;
    input.value = texto;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  }
  async function crear(usuario = USUARIO_EDITOR, lista: readonly Excepcion[] = LISTA_DEMO) {
    api.listarTodas.mockResolvedValue([...lista]);
    auth.fijarUsuario(usuario);
    fixture = TestBed.createComponent(Excepciones);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }
  /** Lista larga: cada RUT con el cuerpo `10000000 + n` y un dígito verificador falso (la pantalla no lo revisa). */
  const muchas = (n: number): Excepcion[] =>
    Array.from({ length: n }, (_, i) => ({
      ...EX_A,
      rut: `${10_000_000 + i}-0`,
      motivo: `Motivo ${i}`,
      creadoEn: `2026-07-${String(10 + (i % 5)).padStart(2, '0')}T${String(10 + i).padStart(2, '0')}:00:00.000Z`,
    }));

  beforeEach(() => {
    api.listarTodas.mockReset();
    api.guardar.mockReset();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ExcepcionesApi, useValue: api }],
    });
    auth = TestBed.inject(AuthFake);
    store = TestBed.inject(ExcepcionesStore);
    reloj = TestBed.inject(Reloj);
    reloj.fijar(MIE_10_00);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => TestBed.inject(Dialog).closeAll());

  describe('lista', () => {
    it('carga la lista al abrir y muestra RUT con formato, decisión, motivo, vigencia y quién la agregó', async () => {
      await crear();
      expect(celdas(fila(EX_A.rut))).toEqual([
        '15.432.876-9',
        'Siempre a Experian',
        'Piloto comercial aprobado por riesgo',
        'Hasta el 15-08-2026',
        'Ana Rojas 13-07 11:00',
        'Editar Quitar',
      ]);
      expect(celdas(fila(EX_B.rut))[3]).toBe('Sin vencimiento');
      expect(celdas(fila(EX_B.rut))[1]).toBe('Nunca a Experian');
    });

    it('la excepción vencida lleva la etiqueta "Venció el …" y la fila atenuada; las vigentes, no', async () => {
      await crear();
      expect(limpio(fila(EX_C.rut).querySelectorAll('td')[3])).toBe('Venció el 10-07-2026');
      expect(fila(EX_C.rut).querySelector('ui-tag .tag.vencida')).not.toBeNull();
      expect(fila(EX_C.rut).classList.contains('vencida')).toBe(true);
      expect(fila(EX_A.rut).classList.contains('vencida')).toBe(false);
    });

    it('con la hora del día siguiente la vigencia de hoy pasa a vencida (hoy cuenta como vigente)', async () => {
      await crear(USUARIO_EDITOR, [{ ...EX_A, vigenteHasta: '2026-07-15' }]);
      expect(limpio(fila(EX_A.rut).querySelectorAll('td')[3])).toBe('Hasta el 15-07-2026');
      reloj.fijar(Date.parse('2026-07-16T14:00:00.000Z'));
      await fixture.whenStable();
      expect(limpio(fila(EX_A.rut).querySelectorAll('td')[3])).toBe('Venció el 15-07-2026');
    });

    it('los contadores de la decisión no cuentan lo que se quitará; "Mostrando X de Y"', async () => {
      await crear();
      const contadores = () => Array.from(el.querySelectorAll('ui-segmented button')).map((b) => limpio(b));
      expect(contadores()).toEqual(['Todas 3', 'Siempre a Experian 1', 'Nunca a Experian 2']);
      expect(conteo()).toBe('Mostrando 3 de 3');
      botonFila(EX_B.rut, 'Quitar').click();
      await fixture.whenStable();
      expect(contadores()).toEqual(['Todas 2', 'Siempre a Experian 1', 'Nunca a Experian 1']);
    });

    it('filtra por decisión', async () => {
      await crear();
      const nunca = Array.from(el.querySelectorAll<HTMLButtonElement>('ui-segmented button')).find((b) =>
        b.textContent?.includes('Nunca'),
      ) as HTMLButtonElement;
      nunca.click();
      await fixture.whenStable();
      expect(filas().map((f) => f.dataset['rut'])).toEqual([EX_B.rut, EX_C.rut]);
      expect(conteo()).toBe('Mostrando 2 de 3');
    });

    it('busca por RUT (con o sin puntos y guion), por motivo y por analista', async () => {
      await crear();
      const ruts = () => filas().map((f) => f.dataset['rut']);
      await escribirBusqueda('15.432.876-9');
      expect(ruts()).toEqual([EX_A.rut]);
      await escribirBusqueda('9876543');
      expect(ruts()).toEqual([EX_B.rut]);
      await escribirBusqueda('PRUEBAS');
      expect(ruts()).toEqual([EX_C.rut]);
      await escribirBusqueda('luis');
      expect(ruts()).toEqual([EX_B.rut]);
    });

    it('sin coincidencias ofrece "Limpiar filtros"; sin excepciones lo dice con el texto del prototipo', async () => {
      await crear();
      await escribirBusqueda('zzz');
      expect(limpio(el.querySelector('ui-empty'))).toBe('Ningún RUT coincide con la búsqueda. Limpiar filtros');
      (el.querySelector('ui-empty button') as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(filas()).toHaveLength(3);

      TestBed.inject(ExcepcionesStore).reiniciar();
      await crear(USUARIO_EDITOR, []);
      expect(limpio(el.querySelector('ui-empty'))).toBe('No hay excepciones: todos los RUT siguen los filtros.');
    });

    it('pagina de a 10 y cuenta "Mostrando 11–12 de 12"', async () => {
      await crear(USUARIO_EDITOR, muchas(12));
      expect(filas()).toHaveLength(10);
      expect(conteo()).toBe('Mostrando 1–10 de 12');
      (
        Array.from(el.querySelectorAll('ui-pager button')).find((b) => b.textContent?.trim() === '2') as HTMLElement
      ).click();
      await fixture.whenStable();
      expect(filas()).toHaveLength(2);
      expect(conteo()).toBe('Mostrando 11–12 de 12');
    });

    it('si falla la carga ofrece "Reintentar"', async () => {
      api.listarTodas.mockRejectedValueOnce(new Error('sin red'));
      await crear();
      expect(limpio(el.querySelector('ui-empty'))).toBe('No se pudo cargar la lista de excepciones. Reintentar');
      api.listarTodas.mockResolvedValue([EX_A]);
      (el.querySelector('ui-empty button') as HTMLButtonElement).click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(filas()).toHaveLength(1);
      });
    });

    it('el motivo y el nombre se muestran como texto: no se interpreta HTML', async () => {
      await crear(USUARIO_EDITOR, [
        { ...EX_A, motivo: '<img src=x onerror="window.__xss=1"><b>negrita</b>', creadoNombre: '<i>Ana</i>' },
      ]);
      expect(el.querySelector('tbody img, tbody b, tbody i')).toBeNull();
      expect(fila(EX_A.rut).textContent).toContain('<img src=x onerror="window.__xss=1"><b>negrita</b>');
      expect(fila(EX_A.rut).textContent).toContain('<i>Ana</i>');
    });
  });

  describe('agregar', () => {
    it('abre el modal del prototipo y, con un RUT inválido, sigue abierto con el mensaje y sin agregar nada', async () => {
      await crear();
      agregarBtn().click();
      const m = await esperarModal('Agregar RUT');
      expect(limpio(m.querySelector('p'))).toBe(
        'Los RUT con excepción vigente se revisan antes de las restricciones y novedades, y su decisión manda sobre ellas.',
      );
      escribirModal('textarea', '12345678-4, 12345678-5');
      escribirModal('input[maxlength]', 'Piloto');
      botonModal('Agregar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(plano(modal()?.querySelector('.form-error'))).toBe(
          'RUT no válido: 12345678-4. Revisa el número y el dígito verificador.',
        );
      });
      expect(modal()).not.toBeNull();
      expect(store.cantidad()).toBe(0);
    });

    it('muestra el mensaje de cada validación: sin RUT, sin motivo, fecha pasada, RUT ya en la lista', async () => {
      await crear();
      agregarBtn().click();
      await esperarModal('Agregar RUT');
      const error = async () => {
        botonModal('Agregar').click();
        await vi.waitFor(() => {
          TestBed.tick();
          expect(modal()?.querySelector('.form-error')).not.toBeNull();
        });
        return plano(modal()?.querySelector('.form-error'));
      };
      expect(await error()).toBe('Ingresa al menos un RUT.');
      escribirModal('textarea', RUT_NUEVO);
      TestBed.tick();
      expect(await error()).toBe('Indica el motivo: queda registrado en la auditoría.');
      escribirModal('input[maxlength]', 'Piloto');
      escribirModal('input[type="date"]', '2026-07-14');
      TestBed.tick();
      expect(await error()).toBe('La fecha de vigencia no puede ser anterior a hoy.');
      escribirModal('input[type="date"]', '');
      escribirModal('textarea', EX_A.rut);
      TestBed.tick();
      expect(await error()).toBe(
        'Ya está en la lista: 15.432.876-9 (Siempre a Experian). Para cambiar sus datos, usa Editar en la lista.',
      );
    });

    it('agrega varios RUT de una vez (coma, espacio, salto de línea, con o sin puntos) como filas nuevas', async () => {
      await crear();
      await escribirBusqueda('algo');
      agregarBtn().click();
      await esperarModal('Agregar RUT');
      escribirModal('textarea', '12.345.678-5,\n1000005-k  12345678-5');
      Array.from(modal()?.querySelectorAll<HTMLButtonElement>('.segctl button') ?? [])
        .find((b) => b.textContent?.includes('Nunca'))
        ?.click();
      escribirModal('input[maxlength]', '  Pidió no recibir ofertas ');
      escribirModal('input[type="date"]', '2026-12-31');
      TestBed.tick();
      botonModal('Agregar').click();
      await esperarSinModal();
      await fixture.whenStable();

      expect(store.cantidad()).toBe(2);
      expect(filas().map((f) => f.dataset['rut'])).toEqual([RUT_NUEVO, RUT_NUEVO_2, EX_A.rut, EX_B.rut, EX_C.rut]);
      expect(celdas(fila(RUT_NUEVO))).toEqual([
        '12.345.678-5 Nuevo',
        'Nunca a Experian',
        'Pidió no recibir ofertas',
        'Hasta el 31-12-2026',
        'Pedro Soto Sin guardar',
        'Editar Descartar',
      ]);
      expect(fila(RUT_NUEVO).classList.contains('dirty')).toBe(true);
      expect(mensajes()).toContain('2 RUT agregados a la lista. Guarda los cambios para aplicarlos.');
      // la búsqueda se limpia para ver lo agregado
      expect((el.querySelector('.search input') as HTMLInputElement).value).toBe('');
    });

    it('un solo RUT: "RUT agregado a la lista…"', async () => {
      await crear();
      agregarBtn().click();
      await esperarModal('Agregar RUT');
      escribirModal('textarea', RUT_NUEVO);
      escribirModal('input[maxlength]', 'Piloto');
      TestBed.tick();
      botonModal('Agregar').click();
      await esperarSinModal();
      expect(mensajes()).toContain('RUT agregado a la lista. Guarda los cambios para aplicarlos.');
    });

    it('Cancelar cierra el modal sin agregar', async () => {
      await crear();
      agregarBtn().click();
      await esperarModal('Agregar RUT');
      botonModal('Cancelar').click();
      await esperarSinModal();
      expect(store.cantidad()).toBe(0);
    });
  });

  describe('quitar y editar', () => {
    it('quitar marca la fila "Se quitará al guardar" (tachada) y ofrece Deshacer', async () => {
      await crear();
      botonFila(EX_B.rut, 'Quitar').click();
      await fixture.whenStable();
      expect(fila(EX_B.rut).classList.contains('quitado')).toBe(true);
      expect(limpio(fila(EX_B.rut).querySelectorAll('td')[0])).toContain('Se quitará al guardar');
      expect(limpio(fila(EX_B.rut).querySelector('.col-act'))).toBe('Deshacer');
      botonFila(EX_B.rut, 'Deshacer').click();
      await fixture.whenStable();
      expect(fila(EX_B.rut).classList.contains('quitado')).toBe(false);
      expect(store.cantidad()).toBe(0);
    });

    it('descartar una fila nueva la saca de la lista', async () => {
      await crear();
      store.agregar([RUT_NUEVO], { tipo: 'SIEMPRE', motivo: 'x', vigenteHasta: null });
      await fixture.whenStable();
      botonFila(RUT_NUEVO, 'Descartar').click();
      await fixture.whenStable();
      expect(el.querySelector(`tr[data-rut="${RUT_NUEVO}"]`)).toBeNull();
    });

    it('editar abre el modal con los datos y deja la fila "Modificado"', async () => {
      await crear();
      botonFila(EX_A.rut, 'Editar').click();
      const m = await esperarModal('Editar RUT');
      expect(limpio(m.querySelector('.rut'))).toBe('15.432.876-9');
      expect(m.querySelector('textarea')).toBeNull(); // el RUT no se cambia
      expect((m.querySelector('input[maxlength]') as HTMLInputElement).value).toBe(EX_A.motivo);
      expect((m.querySelector('input[type="date"]') as HTMLInputElement).value).toBe('2026-08-15');
      Array.from(m.querySelectorAll<HTMLButtonElement>('.segctl button'))
        .find((b) => b.textContent?.includes('Nunca'))
        ?.click();
      escribirModal('input[maxlength]', 'Cambió la decisión');
      escribirModal('input[type="date"]', '');
      TestBed.tick();
      botonModal('Aceptar').click();
      await esperarSinModal();
      await fixture.whenStable();
      expect(celdas(fila(EX_A.rut)).slice(0, 4)).toEqual([
        '15.432.876-9 Modificado',
        'Nunca a Experian',
        'Cambió la decisión',
        'Sin vencimiento',
      ]);
      expect(store.construirLote()?.editar).toEqual([
        { rut: EX_A.rut, tipo: 'NUNCA', motivo: 'Cambió la decisión', vigenteHasta: null, version: 1 },
      ]);
    });

    it('editar valida el motivo y la vigencia; se puede conservar una vigencia ya vencida', async () => {
      await crear();
      botonFila(EX_C.rut, 'Editar').click();
      await esperarModal('Editar RUT');
      escribirModal('input[maxlength]', '   ');
      TestBed.tick();
      botonModal('Aceptar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(modal()?.querySelector('.form-error'))).toBe(
          'Indica el motivo: queda registrado en la auditoría.',
        );
      });
      escribirModal('input[maxlength]', 'Solo cambia el motivo');
      TestBed.tick();
      botonModal('Aceptar').click();
      await esperarSinModal();
      expect(store.construirLote()?.editar[0]).toMatchObject({
        vigenteHasta: '2026-07-10',
        motivo: 'Solo cambia el motivo',
      });
    });
  });

  describe('solo lectura', () => {
    it('el Lector ve la lista con Agregar, Editar y Quitar deshabilitados', async () => {
      await crear(USUARIO_LECTOR);
      expect(filas()).toHaveLength(3);
      expect(agregarBtn().disabled).toBe(true);
      expect(botonFila(EX_A.rut, 'Editar').disabled).toBe(true);
      expect(botonFila(EX_A.rut, 'Quitar').disabled).toBe(true);
    });

    it('dentro del horario de bloqueo la lista queda solo para leer', async () => {
      reloj.fijar(MIE_23_30);
      await crear();
      expect(agregarBtn().disabled).toBe(true);
      expect(botonFila(EX_A.rut, 'Quitar').disabled).toBe(true);
      reloj.fijar(MIE_10_00);
      await fixture.whenStable();
      expect(agregarBtn().disabled).toBe(false);
      expect(botonFila(EX_A.rut, 'Quitar').disabled).toBe(false);
    });
  });
});

import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { GuardarCambios, ItemConfig } from '@originacion/contracts';
import { textoVisible } from '../../../shared/texto-prueba';
import { ToastService } from '../../../shared/toast/toast.service';
import { ConfiguracionApi, ErrorGuardar } from '../../../state/configuracion.api';
import { ErrorGuardarExcepciones, ExcepcionesApi } from '../../../state/excepciones.api';
import { ExcepcionesStore } from '../../../state/excepciones.store';
import {
  EX_A,
  EX_B,
  LISTA_DEMO,
  RUT_NUEVO,
  modificada,
  respuestaGuardado,
  sinRut,
} from '../../../state/excepciones.testing';
import { Reloj } from '../../../shared/reloj/reloj';
import { ConfiguracionStore } from '../../../state/configuracion.store';
import { MIE_10_00, R_RENTA, conVersion, respuestaDemo } from '../../../state/configuracion.testing';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../../auth/auth.testing';
import {
  FlujoGuardado,
  MENSAJE_DESCARTADO,
  MENSAJE_ERROR_GUARDAR,
  MENSAJE_GUARDADO_CANCELADO,
  textoGuardado,
} from './flujo-guardado';

const LOTE_ID = '0b8f4ac2-6b0c-4f43-8f6a-5a2c6e0d9c11';

describe('FlujoGuardado', () => {
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  const apiEx = { listarTodas: vi.fn(), guardar: vi.fn() };
  let excepciones: ExcepcionesStore;
  let flujo: FlujoGuardado;
  let store: ConfiguracionStore;
  let auth: AuthFake;
  let toast: ToastService;

  const modal = () => document.querySelector('ui-modal') as HTMLElement | null;
  const mensajes = () => toast.toasts().map((t) => t.mensaje);
  const boton = (texto: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('ui-modal button')).find(
      (b) => b.textContent?.trim() === texto,
    );
  const tinta = textoVisible;
  /** Espera a que el modal con ese título esté dibujado. */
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
  const loteEnviado = (n: number): GuardarCambios => api.guardar.mock.calls[n]?.[0];

  async function iniciar(respuesta = respuestaDemo()) {
    api.leer.mockResolvedValue(respuesta);
    await store.cargar();
  }

  const conflicto = (servidor: ItemConfig) =>
    new ErrorGuardar(409, {
      code: 'CONFLICTO',
      conflictos: [
        {
          id: servidor.id,
          servidor: {
            data: servidor.data as { on: boolean; value: number },
            version: servidor.version,
            por: servidor.por,
            porNombre: servidor.porNombre,
            en: servidor.en,
          },
        },
      ],
    });

  beforeEach(() => {
    api.leer.mockReset();
    api.guardar.mockReset();
    apiEx.listarTodas.mockReset().mockResolvedValue([...LISTA_DEMO]);
    apiEx.guardar.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        ...PROVIDERS_AUTH_FAKE,
        { provide: ConfiguracionApi, useValue: api },
        { provide: ExcepcionesApi, useValue: apiEx },
      ],
    });
    excepciones = TestBed.inject(ExcepcionesStore);
    auth = TestBed.inject(AuthFake);
    auth.fijarUsuario(USUARIO_EDITOR);
    store = TestBed.inject(ConfiguracionStore);
    TestBed.inject(Reloj).fijar(MIE_10_00);
    toast = TestBed.inject(ToastService);
    flujo = TestBed.inject(FlujoGuardado);
  });

  afterEach(() => TestBed.inject(Dialog).closeAll());

  describe('guardar limpio', () => {
    it('el modal lista cada ítem con `antes → después` y el comentario viaja en el lote', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicar('n_BCO_DEU_CON_CUO', { on: false, monto: 500000, meses: 1 });
      api.guardar.mockResolvedValue({
        items: [
          conVersion(R_RENTA, 4, { on: true, value: 2500000 }, 'Pedro Soto'),
          conVersion(
            respuestaDemo().items.find((i) => i.id === 'n_BCO_DEU_CON_CUO') as ItemConfig,
            4,
            { on: false, monto: 500000, meses: 1 },
            'Pedro Soto',
          ),
        ],
        configVersion: 12,
        loteId: LOTE_ID,
      });

      const guardado = flujo.guardar();
      const m = await esperarModal('Guardar cambios');
      expect(tinta(m.querySelector('p'))).toBe(
        'Los cambios se aplicarán en la próxima ejecución del proceso y quedarán registrados en la auditoría.',
      );
      const lineas = Array.from(m.querySelectorAll('li')).map((li) => tinta(li));
      expect(lineas).toEqual([
        'Renta mínima prospecto montoExclusionProspecto Renta mínima: $2.200.000 → Renta mínima: $2.500.000',
        'BCO_DEU_CON_CUO BCO_DEU_CON_CUO Δ &gt; $500.000 y ≥ 1 mes → Inactivo', // `textoVisible` lee el HTML: el ">" va escapado
      ]);
      expect(m.querySelector('li .code')?.textContent).toBe('montoExclusionProspecto');

      const area = m.querySelector('textarea') as HTMLTextAreaElement;
      area.value = 'Ajuste de renta';
      area.dispatchEvent(new Event('input'));
      boton('Guardar')?.click();
      await guardado;

      expect(loteEnviado(0)).toEqual({
        comentario: 'Ajuste de renta',
        cambios: [
          { id: 'r_renta_min', version: 3, data: { on: true, value: 2500000 } },
          { id: 'n_BCO_DEU_CON_CUO', version: 3, data: { on: false, monto: 500000, meses: 1 } },
        ],
      });
      expect(mensajes()).toEqual([textoGuardado(2)]);
      expect(textoGuardado(2)).toBe('✓ 2 cambios guardados y registrados en auditoría');
      expect(textoGuardado(1)).toBe('✓ 1 cambio guardado y registrado en auditoría');
      expect(store.dirtyIds()).toEqual([]);
      expect(store.base()['r_renta_min']?.version).toBe(4);
    });

    it('escapa los valores de usuario: un nombre con HTML se ve como texto, no se interpreta', async () => {
      const malicioso: ItemConfig = { ...R_RENTA, nombre: '<img src=x onerror=alert(1)>', codigos: ['<b>x</b>'] };
      const base = respuestaDemo();
      await iniciar({ ...base, items: base.items.map((i) => (i.id === malicioso.id ? malicioso : i)) });
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      void flujo.guardar();
      const m = await esperarModal('Guardar cambios');
      const li = m.querySelector('li') as HTMLElement;
      expect(li.querySelector('img')).toBeNull();
      expect(li.querySelector('.code')?.textContent).toBe('<b>x</b>');
      expect(li.textContent).toContain('<img src=x onerror=alert(1)>');
    });

    it('avisa cuántos campos fueron modificados por otro analista', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      void flujo.guardar();
      const m = await esperarModal('Guardar cambios');
      expect(tinta(m.querySelector('p b'))).toBe(
        '1 de estos campos fueron modificados por otro analista: tendrás que resolverlos.',
      );
    });

    it('cancelar no guarda nada', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      const guardado = flujo.guardar();
      await esperarModal('Guardar cambios');
      boton('Cancelar')?.click();
      await guardado;
      expect(api.guardar).not.toHaveBeenCalled();
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
      expect(mensajes()).toEqual([]);
    });

    it('sin cambios o como Lector no abre el modal', async () => {
      await iniciar();
      await flujo.guardar();
      expect(modal()).toBeNull();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      auth.fijarUsuario(USUARIO_LECTOR);
      await flujo.guardar();
      expect(modal()).toBeNull();
      expect(api.guardar).not.toHaveBeenCalled();
    });

    it('un error de red muestra un aviso y deja el borrador intacto', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      api.guardar.mockRejectedValue(new Error('red'));
      const guardado = flujo.guardar();
      await esperarModal('Guardar cambios');
      boton('Guardar')?.click();
      await guardado;
      expect(mensajes()).toEqual([MENSAJE_ERROR_GUARDAR]);
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
      expect(flujo.ocupado()).toBe(false);
    });

    it('423 muestra el modal "Edición bloqueada" y conserva los cambios', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      api.guardar.mockRejectedValue(
        new ErrorGuardar(423, { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-07-16T08:00:00.000Z' }),
      );
      const guardado = flujo.guardar();
      await esperarModal('Guardar cambios');
      boton('Guardar')?.click();
      const bloqueado = await esperarModal('Edición bloqueada');
      expect(bloqueado.textContent).toContain('Tus cambios siguen en pantalla');
      boton('Entendido')?.click();
      await guardado;
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
    });
  });

  describe('conflicto', () => {
    const suyo = () => conVersion(R_RENTA, 7, { on: true, value: 2800000 }, 'Luis Pérez');

    async function hastaElConflicto() {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      api.guardar.mockRejectedValueOnce(conflicto(suyo()));
      const guardado = flujo.guardar();
      await esperarModal('Guardar cambios');
      const area = modal()?.querySelector('textarea') as HTMLTextAreaElement;
      area.value = 'Mi comentario';
      area.dispatchEvent(new Event('input'));
      boton('Guardar')?.click();
      const m = await esperarModal('Conflicto de edición');
      return { guardado, m };
    }

    it('muestra mi valor y el de quien guardó, con "Mantener el mío" elegido por omisión', async () => {
      const { guardado, m } = await hastaElConflicto();
      expect(tinta(m.querySelector('p'))).toBe(
        'Mientras editabas, otro analista guardó cambios en 1 campo que tú también modificaste. No se guardó nada todavía. Elige qué versión conservar; tus demás cambios se mantienen.',
      );
      expect(m.querySelector('textarea')).toBeNull();
      const opciones = Array.from(m.querySelectorAll('.cf-opt'));
      expect(opciones.map((o) => tinta(o))).toEqual([
        'Mantener el mío Pedro Soto · sin guardar Renta mínima: $2.500.000',
        'Usar el de Luis Pérez v7 · hace 1 min Renta mínima: $2.800.000',
      ]);
      expect(opciones.map((o) => (o.querySelector('input') as HTMLInputElement).checked)).toEqual([true, false]);
      boton('Cancelar')?.click();
      await guardado;
    });

    it('"mantener el mío": reintenta con `sobrescribe` y el mismo comentario', async () => {
      const { guardado, m } = await hastaElConflicto();
      api.guardar.mockResolvedValueOnce({
        items: [conVersion(R_RENTA, 8, { on: true, value: 2500000 }, 'Pedro Soto')],
        configVersion: 13,
        loteId: LOTE_ID,
      });
      expect(m.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Renta mínima prospecto');
      boton('Resolver y guardar')?.click();
      await guardado;

      expect(api.guardar).toHaveBeenCalledTimes(2);
      expect(loteEnviado(1)).toEqual({
        comentario: 'Mi comentario',
        cambios: [{ id: 'r_renta_min', version: 7, data: { on: true, value: 2500000 }, sobrescribe: 'Luis Pérez v7' }],
      });
      expect(mensajes()).toEqual([textoGuardado(1)]);
      expect(store.dirtyIds()).toEqual([]);
      expect(store.remote()).toEqual({});
      expect(store.overwrite()).toEqual({});
      expect(store.base()['r_renta_min']?.version).toBe(8);
    });

    it('"usar el suyo": descarta mi cambio, adopta el remoto y no vuelve a llamar a la API', async () => {
      const { guardado, m } = await hastaElConflicto();
      const usarSuyo = m.querySelector<HTMLInputElement>('input[value="suyo"]');
      usarSuyo?.click();
      boton('Resolver y guardar')?.click();
      await guardado;

      expect(api.guardar).toHaveBeenCalledTimes(1);
      expect(store.dirtyIds()).toEqual([]);
      expect(store.draft()['r_renta_min']).toEqual({ on: true, value: 2800000 });
      expect(store.base()['r_renta_min']?.version).toBe(7);
      expect(store.remote()).toEqual({});
      expect(mensajes()).toEqual([]);
    });

    it('cancelar el conflicto deja el campo marcado y avisa', async () => {
      const { guardado } = await hastaElConflicto();
      boton('Cancelar')?.click();
      await guardado;
      expect(mensajes()).toEqual([MENSAJE_GUARDADO_CANCELADO]);
      expect(Object.keys(store.remote())).toEqual(['r_renta_min']);
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
      expect(flujo.ocupado()).toBe(false);
    });

    it('si en el reintento otro analista vuelve a guardar, abre un nuevo conflicto con su versión', async () => {
      const { guardado } = await hastaElConflicto();
      api.guardar.mockRejectedValueOnce(conflicto(conVersion(R_RENTA, 8, { on: true, value: 2900000 }, 'Ana Rojas')));
      boton('Resolver y guardar')?.click();
      const m = await vi.waitFor(() => {
        TestBed.tick();
        const abierto = modal();
        expect(abierto?.textContent).toContain('Usar el de Ana Rojas');
        return abierto as HTMLElement;
      });
      expect(m.querySelector('h3')?.textContent).toBe('Conflicto de edición');
      boton('Cancelar')?.click();
      await guardado;
    });
  });

  describe('descartar', () => {
    it('confirma, vuelve el borrador a la base y avisa', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      const descartado = flujo.descartar();
      const m = await esperarModal('Descartar cambios');
      expect(tinta(m.querySelector('p'))).toBe(
        'Se perderán 1 cambio sin guardar y se cargará la última versión guardada.',
      );
      expect(m.querySelector('textarea')).toBeNull();
      boton('Descartar')?.click();
      await descartado;
      expect(store.dirtyIds()).toEqual([]);
      expect(store.draft()['r_renta_min']).toEqual(R_RENTA.data);
      expect(mensajes()).toEqual([MENSAJE_DESCARTADO]);
    });

    it('cancelar conserva los cambios', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      const descartado = flujo.descartar();
      await esperarModal('Descartar cambios');
      boton('Cancelar')?.click();
      await descartado;
      await esperarSinModal();
      expect(store.dirtyIds()).toEqual(['r_renta_min']);
      expect(mensajes()).toEqual([]);
    });

    it('si otro analista guardó el ítem, descartar carga su versión', async () => {
      await iniciar();
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      store.aplicarSync([conVersion(R_RENTA, 4, { on: true, value: 2800000 })]);
      const descartado = flujo.descartar();
      await esperarModal('Descartar cambios');
      boton('Descartar')?.click();
      await descartado;
      expect(store.base()['r_renta_min']?.version).toBe(4);
      expect(store.draft()['r_renta_min']).toEqual({ on: true, value: 2800000 });
      expect(store.remote()).toEqual({});
    });
  });

  describe('excepciones por RUT', () => {
    const datos = { tipo: 'SIEMPRE', motivo: 'Piloto', vigenteHasta: null } as const;
    const lineas = () => Array.from(modal()?.querySelectorAll('li') ?? []).map((li) => tinta(li));
    /** Abre el flujo, espera el modal "Guardar cambios" y escribe el comentario; devuelve la promesa del flujo. */
    async function abrir(comentario = '') {
      const guardado = flujo.guardar();
      await esperarModal('Guardar cambios');
      if (comentario) {
        const area = modal()?.querySelector('textarea') as HTMLTextAreaElement;
        area.value = comentario;
        area.dispatchEvent(new Event('input'));
      }
      return { guardado };
    }

    beforeEach(async () => {
      await iniciar();
      await excepciones.cargar();
    });

    it('el modal lista los RUT con Agregar, Modificar y Quitar (máximo 8, escapado) y guarda solo las excepciones', async () => {
      excepciones.agregar([RUT_NUEVO], datos);
      excepciones.editar(EX_A.rut, { ...datos, tipo: 'NUNCA' });
      excepciones.quitar(EX_B.rut);
      apiEx.guardar.mockResolvedValue(
        respuestaGuardado(
          [{ ...EX_A, rut: RUT_NUEVO, ...datos }, modificada(EX_A, 2, { ...datos, tipo: 'NUNCA' })],
          [EX_B.rut],
        ),
      );

      const { guardado } = await abrir('Revisión');
      expect(lineas()).toEqual([
        'Excepciones por RUT excepcion_rut Agregar 12.345.678-5 · Siempre a Experian Modificar 15.432.876-9 · Nunca a Experian Quitar 9.876.543-3 · Nunca a Experian',
      ]);
      boton('Guardar')?.click();
      await guardado;

      expect(api.guardar).not.toHaveBeenCalled(); // no hay cambios de configuración
      expect(apiEx.guardar.mock.calls[0]?.[0]).toMatchObject({
        comentario: 'Revisión',
        agregar: [{ rut: RUT_NUEVO }],
        editar: [{ rut: EX_A.rut, version: 1 }],
        quitar: [{ rut: EX_B.rut, version: 1 }],
      });
      expect(mensajes()).toEqual([textoGuardado(3)]);
      expect(excepciones.cantidad()).toBe(0);
    });

    it('con más de 8 RUT el modal dice "y N más"', async () => {
      excepciones.agregar(
        Array.from({ length: 10 }, (_, i) => `${20_000_000 + i}-0`),
        datos,
      );
      const { guardado } = await abrir();
      expect(tinta(modal()?.querySelector('li'))).toContain('y 2 más');
      boton('Cancelar')?.click();
      await guardado;
      expect(apiEx.guardar).not.toHaveBeenCalled();
    });

    it('configuración y excepciones juntas: dos guardados, un solo aviso con el total, con el mismo comentario', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      excepciones.agregar([RUT_NUEVO], datos);
      api.guardar.mockResolvedValue({
        items: [conVersion(R_RENTA, 4, { on: true, value: 2500000 }, 'Pedro Soto')],
        configVersion: 11,
        loteId: LOTE_ID,
      });
      apiEx.guardar.mockResolvedValue(respuestaGuardado([{ ...EX_A, rut: RUT_NUEVO }]));

      const { guardado } = await abrir('Todo junto');
      expect(lineas()).toHaveLength(2);
      boton('Guardar')?.click();
      await guardado;

      expect(loteEnviado(0).comentario).toBe('Todo junto');
      expect(apiEx.guardar.mock.calls[0]?.[0].comentario).toBe('Todo junto');
      expect(mensajes()).toEqual([textoGuardado(2)]);
    });

    it('si falla la configuración no se envían las excepciones y todo queda como borrador', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      excepciones.agregar([RUT_NUEVO], datos);
      api.guardar.mockRejectedValue(new Error('red'));
      const { guardado } = await abrir();
      boton('Guardar')?.click();
      await guardado;
      expect(apiEx.guardar).not.toHaveBeenCalled();
      expect(mensajes()).toEqual([MENSAJE_ERROR_GUARDAR]);
      expect(excepciones.cantidad()).toBe(1);
    });

    it('si la configuración se guardó y las excepciones fallan, avisa lo guardado y luego el error', async () => {
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      excepciones.agregar([RUT_NUEVO], datos);
      api.guardar.mockResolvedValue({
        items: [conVersion(R_RENTA, 4, { on: true, value: 2500000 }, 'Pedro Soto')],
        configVersion: 11,
        loteId: LOTE_ID,
      });
      apiEx.guardar.mockRejectedValue(new Error('red'));
      const { guardado } = await abrir();
      boton('Guardar')?.click();
      await guardado;
      expect(mensajes()).toEqual([textoGuardado(1), MENSAJE_ERROR_GUARDAR]);
      expect(store.dirtyIds()).toEqual([]);
      expect(excepciones.cantidad()).toBe(1);
    });

    it('423 de las excepciones abre el modal "Edición bloqueada" y conserva los RUT', async () => {
      excepciones.agregar([RUT_NUEVO], datos);
      apiEx.guardar.mockRejectedValue(
        new ErrorGuardarExcepciones(423, {
          code: 'EDICION_BLOQUEADA',
          desde: 23,
          hasta: 4,
          hastaIso: '2026-07-16T08:00:00.000Z',
        }),
      );
      const { guardado } = await abrir();
      boton('Guardar')?.click();
      await esperarModal('Edición bloqueada');
      boton('Entendido')?.click();
      await guardado;
      expect(excepciones.cantidad()).toBe(1);
    });

    describe('conflicto de un RUT', () => {
      const delOtro = () => modificada(EX_A, 2, { motivo: 'Del otro' });
      const servidorSinRut = sinRut(delOtro());

      async function hastaElConflicto() {
        excepciones.editar(EX_A.rut, { ...datos, motivo: 'Mío' });
        apiEx.guardar.mockRejectedValueOnce(
          new ErrorGuardarExcepciones(409, {
            code: 'CONFLICTO',
            conflictos: [{ operacion: 'editar', indice: 0, servidor: servidorSinRut }],
          } as never),
        );
        const { guardado } = await abrir('Mi comentario');
        boton('Guardar')?.click();
        const m = await esperarModal('Conflicto de edición');
        return { guardado, m };
      }

      it('muestra mi cambio y el del otro analista por RUT, con "Mantener el mío" por omisión', async () => {
        const { guardado, m } = await hastaElConflicto();
        expect(tinta(m.querySelector('p'))).toBe(
          'Mientras editabas, otro analista guardó cambios en 1 RUT que tú también modificaste. No se guardó nada todavía. Elige qué versión conservar; tus demás cambios se mantienen.',
        );
        expect(m.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('15.432.876-9');
        expect(Array.from(m.querySelectorAll('.cf-opt')).map((o) => tinta(o))).toEqual([
          'Mantener el mío Pedro Soto · sin guardar Siempre a Experian · Mío · sin vencimiento',
          'Usar el de luis.perez@demo.local v2 · hace 1 min Siempre a Experian · Del otro · hasta el 15-08-2026',
        ]);
        boton('Cancelar')?.click();
        await guardado;
        expect(mensajes()).toEqual([MENSAJE_GUARDADO_CANCELADO]);
        expect(excepciones.cantidad()).toBe(1);
      });

      it('"mantener el mío" reintenta con la versión nueva, `sobrescribe` y el mismo comentario', async () => {
        const { guardado } = await hastaElConflicto();
        apiEx.guardar.mockResolvedValueOnce(
          respuestaGuardado([modificada(EX_A, 3, { motivo: 'Mío', vigenteHasta: null })]),
        );
        boton('Resolver y guardar')?.click();
        await guardado;
        expect(apiEx.guardar.mock.calls[1]?.[0]).toMatchObject({
          comentario: 'Mi comentario',
          editar: [{ rut: EX_A.rut, motivo: 'Mío', version: 2, sobrescribe: 'luis.perez@demo.local v2' }],
        });
        expect(mensajes()).toEqual([textoGuardado(1)]);
      });

      it('"usar el suyo" descarta mi cambio y no vuelve a llamar a la API', async () => {
        const { guardado, m } = await hastaElConflicto();
        (m.querySelectorAll('.cf-opt input')[1] as HTMLInputElement).click();
        boton('Resolver y guardar')?.click();
        await guardado;
        expect(apiEx.guardar).toHaveBeenCalledTimes(1);
        expect(excepciones.cantidad()).toBe(0);
        expect(excepciones.filas().find((f) => f.rut === EX_A.rut)?.motivo).toBe('Del otro');
      });
    });

    it('descartar quita también los cambios de excepciones y la barra los cuenta', async () => {
      excepciones.agregar([RUT_NUEVO], datos);
      store.aplicar('r_renta_min', { on: true, value: 2500000 });
      const descarte = flujo.descartar();
      const m = await esperarModal('Descartar cambios');
      expect(tinta(m.querySelector('p'))).toBe(
        'Se perderán 2 cambios sin guardar y se cargará la última versión guardada.',
      );
      boton('Descartar')?.click();
      await descarte;
      expect(excepciones.cantidad()).toBe(0);
      expect(store.dirtyIds()).toEqual([]);
    });
  });
});

import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROVIDERS_AUTH_FAKE } from '../../core/auth/auth.testing';
import { textoVisible } from '../../shared/texto-prueba';
import { ToastService } from '../../shared/toast/toast.service';
import { ConfiguracionApi } from '../../state/configuracion.api';
import { AHORA_DEMO, R_RENTA } from '../../state/configuracion.testing';
import { ErrorVariables, VariablesApi } from './variables.api';
import { Variables } from './variables';
import { ESPERA_BUSQUEDA_MS } from './variables.store';
import { LISTA_DEMO, LOTE_ID, V_CUOTAS, V_MORA, V_RENTA, respuestaLista, variableDemo } from './variables.testing';

describe('Variables (pantalla)', () => {
  const api = { listar: vi.fn(), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() };
  const apiConfiguracion = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  let fixture: ComponentFixture<Variables>;
  let el: HTMLElement;
  let toast: ToastService;

  const limpio = textoVisible;
  const filas = () => Array.from(el.querySelectorAll<HTMLElement>('tbody tr'));
  const celdas = (fila: HTMLElement | undefined) =>
    Array.from(fila?.querySelectorAll('td') ?? []).map((c) => limpio(c));
  const fila = (id: string) => el.querySelector<HTMLElement>(`tr[data-id="${id}"]`) as HTMLElement;
  const switchDe = (id: string) => fila(id).querySelector('input[role="switch"]') as HTMLInputElement;
  const conteo = () => limpio(el.querySelector('.result-count'));
  const mensajes = () => toast.toasts().map((t) => t.mensaje);
  const botonPantalla = (texto: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => limpio(b) === texto) as HTMLButtonElement;
  const botonFila = (id: string, texto: string) =>
    Array.from(fila(id).querySelectorAll('button')).find((b) => limpio(b) === texto) as HTMLButtonElement;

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
  function escribirModal(selector: string, valor: string): void {
    const campo = modal()?.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const erroresModal = () => Array.from(modal()?.querySelectorAll('.form-error') ?? []).map((e) => limpio(e));

  async function asentar() {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(el.querySelector('[aria-busy="true"]')).toBeNull();
      expect(limpio(el)).not.toContain('Cargando variables');
    });
  }
  async function crear() {
    fixture = TestBed.createComponent(Variables);
    el = fixture.nativeElement as HTMLElement;
    await asentar();
  }
  const errorApi = (status: number, cuerpo: unknown) => new ErrorVariables(status, cuerpo);

  beforeEach(() => {
    vi.resetAllMocks();
    api.listar.mockResolvedValue(respuestaLista());
    apiConfiguracion.leer.mockResolvedValue({ items: [R_RENTA], configVersion: 1, ahora: AHORA_DEMO });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        ...PROVIDERS_AUTH_FAKE,
        { provide: VariablesApi, useValue: api },
        { provide: ConfiguracionApi, useValue: apiConfiguracion },
      ],
    });
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => {
    TestBed.inject(Dialog).closeAll();
    vi.useRealTimers();
  });

  describe('listado', () => {
    it('muestra código, nombre, diccionario, tipo, descripción y el estado de cada ficha, y el conteo', async () => {
      await crear();
      expect(filas().map((f) => celdas(f).slice(0, 5))).toEqual([
        [
          'BCO_DEU_CON_CUO',
          'Deuda de consumo en cuotas',
          'BANCO',
          'Literal',
          'Saldo de deuda de consumo con cuotas en el banco',
        ],
        ['CMF_MORA_90', 'Mora CMF a 90 días', 'CMF', 'Rango', '—'],
        ['REN_PROM_6M', 'Renta promedio 6 meses', 'RENTA', 'Rango', 'Descripción de c3'],
      ]);
      expect(switchDe('a1').checked).toBe(true);
      expect(switchDe('b2').checked).toBe(false);
      expect(conteo()).toBe('3 variables');
      expect(limpio(el.querySelector('.search input')?.parentElement)).toBe('');
    });

    it('conteo en singular', async () => {
      api.listar.mockResolvedValue(respuestaLista([V_CUOTAS]));
      await crear();
      expect(conteo()).toBe('1 variable');
    });

    it('un texto con marcas HTML se muestra como texto', async () => {
      api.listar.mockResolvedValue(respuestaLista([variableDemo('x1', { nombre: '<b>Negrita</b>' })]));
      await crear();
      expect(filas()[0]?.querySelector('b')).toBeNull();
      expect(filas()[0]?.querySelectorAll('td')[1]?.textContent?.trim()).toBe('<b>Negrita</b>');
    });

    it('el filtro por diccionario pide la lista con ese diccionario', async () => {
      await crear();
      api.listar.mockResolvedValue(respuestaLista([V_MORA]));
      const select = el.querySelector('select[aria-label="Diccionario"]') as HTMLSelectElement;
      select.value = String(Array.from(select.options).findIndex((o) => o.text === 'CMF'));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(api.listar).toHaveBeenLastCalledWith({ diccionario: 'CMF' });
        expect(filas()).toHaveLength(1);
      });
      expect(celdas(filas()[0])[0]).toBe('CMF_MORA_90');
    });

    it('la búsqueda espera a que se deje de escribir y luego consulta la API', async () => {
      await crear();
      vi.useFakeTimers();
      const input = el.querySelector('.search input') as HTMLInputElement;
      input.value = 'mora';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      vi.advanceTimersByTime(ESPERA_BUSQUEDA_MS - 10);
      TestBed.tick();
      expect(api.listar).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(20);
      TestBed.tick();
      expect(api.listar).toHaveBeenLastCalledWith({ q: 'mora' });
    });

    it('sin resultados con filtros: mensaje y «Limpiar filtros» restablece', async () => {
      await crear();
      api.listar.mockResolvedValue(respuestaLista([]));
      const select = el.querySelector('select[aria-label="Diccionario"]') as HTMLSelectElement;
      select.value = '2';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('Ninguna variable coincide con la búsqueda.');
      });
      api.listar.mockResolvedValue(respuestaLista());
      botonPantalla('Limpiar filtros').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(filas()).toHaveLength(3);
      });
      expect(api.listar).toHaveBeenLastCalledWith({});
    });

    it('catálogo vacío sin filtros: invita a crear la primera variable', async () => {
      api.listar.mockResolvedValue(respuestaLista([]));
      await crear();
      expect(limpio(el)).toContain('El catálogo no tiene variables.');
      expect(el.querySelector('table')).toBeNull();
      expect(botonPantalla('Limpiar filtros')).toBeUndefined();
      expect(conteo()).toBe('0 variables');
    });

    it('error de carga: mensaje con «Reintentar» que vuelve a pedir la lista', async () => {
      api.listar.mockRejectedValueOnce(new Error('red'));
      await crear();
      expect(limpio(el)).toContain('No se pudo cargar el catálogo de variables.');
      expect(conteo()).toBe('');
      botonPantalla('Reintentar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(filas()).toHaveLength(3);
      });
    });

    it('mientras carga por primera vez muestra «Cargando variables…»', async () => {
      api.listar.mockReturnValue(new Promise(() => undefined));
      fixture = TestBed.createComponent(Variables);
      el = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
      TestBed.tick();
      expect(limpio(el)).toContain('Cargando variables…');
    });
  });

  describe('activar y desactivar', () => {
    it('el switch guarda al instante con la versión de la ficha', async () => {
      await crear();
      api.editar.mockResolvedValue({ variable: { ...V_CUOTAS, activa: false, version: 2 }, loteId: LOTE_ID });
      switchDe('a1').click();
      await vi.waitFor(() => expect(api.editar).toHaveBeenCalledWith('a1', { version: 1, activa: false }));
      await vi.waitFor(() => expect(mensajes()).toContain('Variable desactivada'));
      TestBed.tick();
      expect(switchDe('a1').checked).toBe(false);
      expect(api.listar).toHaveBeenCalledTimes(1); // no recarga la lista
    });

    it('activar una inactiva usa su versión actual', async () => {
      await crear();
      api.editar.mockResolvedValue({ variable: { ...V_MORA, activa: true, version: 4 }, loteId: LOTE_ID });
      switchDe('b2').click();
      await vi.waitFor(() => expect(api.editar).toHaveBeenCalledWith('b2', { version: 3, activa: true }));
      await vi.waitFor(() => expect(mensajes()).toContain('Variable activada'));
    });

    it('si el guardado falla, el switch vuelve a su estado y se avisa', async () => {
      await crear();
      api.editar.mockRejectedValue(new Error('red'));
      switchDe('a1').click();
      await vi.waitFor(() => expect(mensajes()).toContain('No se pudo guardar el cambio. Inténtalo de nuevo.'));
      TestBed.tick();
      expect(switchDe('a1').checked).toBe(true);
    });

    it('409: avisa «La variable cambió» y deja la ficha del servidor', async () => {
      await crear();
      const delServidor = { ...V_CUOTAS, nombre: 'Nombre del servidor', activa: false, version: 7 };
      api.editar.mockRejectedValue(errorApi(409, { code: 'CONFLICTO', servidor: delServidor }));
      switchDe('a1').click();
      await vi.waitFor(() => expect(mensajes().some((m) => m.startsWith('La variable cambió'))).toBe(true));
      TestBed.tick();
      expect(celdas(fila('a1'))[1]).toBe('Nombre del servidor');
      expect(switchDe('a1').checked).toBe(false);
    });

    it('409 con la ficha eliminada por otro: avisa y la quita de la lista', async () => {
      await crear();
      api.editar.mockRejectedValue(errorApi(409, { code: 'CONFLICTO', servidor: null }));
      switchDe('a1').click();
      await vi.waitFor(() => expect(mensajes().some((m) => m.includes('la eliminó'))).toBe(true));
      TestBed.tick();
      expect(el.querySelector('tr[data-id="a1"]')).toBeNull();
      expect(conteo()).toBe('2 variables');
    });

    it('403: aviso de falta de permiso fijo en la pantalla y el switch vuelve a su estado', async () => {
      await crear();
      api.editar.mockRejectedValue(errorApi(403, { code: 'SIN_PERMISO' }));
      switchDe('a1').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
          'No tienes permiso para modificar el catálogo de variables.',
        );
      });
      expect(switchDe('a1').checked).toBe(true);
    });
  });

  describe('nueva variable', () => {
    const NUEVA = variableDemo('n1', { codigo: 'BCO_NUEVA', nombre: 'Variable nueva' });

    async function abrirYLlenar() {
      await crear();
      botonPantalla('Nueva variable').click();
      await esperarModal('Nueva variable');
      escribirModal('input[placeholder="BCO_DEU_CON_CUO"]', ' BCO_NUEVA ');
      escribirModal('input[maxlength="200"]', 'Variable nueva');
    }

    it('crea con los datos del formulario, avisa y recarga la lista', async () => {
      await abrirYLlenar();
      escribirModal('textarea', 'Una descripción');
      (modal()?.querySelector('input[role="radio"], button[role="radio"]:nth-child(2)') as HTMLButtonElement).click();
      api.crear.mockResolvedValue({ variable: NUEVA, loteId: LOTE_ID });
      api.listar.mockResolvedValue(respuestaLista([NUEVA, ...LISTA_DEMO]));
      botonModal('Crear').click();
      await esperarSinModal();
      await vi.waitFor(() => expect(api.crear).toHaveBeenCalled());
      expect(api.crear).toHaveBeenCalledWith({
        codigo: 'BCO_NUEVA',
        nombre: 'Variable nueva',
        diccionario: 'BANCO',
        tipo: 'rango',
        descripcion: 'Una descripción',
        activa: true,
      });
      await vi.waitFor(() => expect(mensajes()).toContain('Variable creada'));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(filas()).toHaveLength(4);
      });
    });

    it('valida contra el esquema: el modal sigue abierto con el mensaje en cada campo y no llama a la API', async () => {
      await crear();
      botonPantalla('Nueva variable').click();
      await esperarModal('Nueva variable');
      escribirModal('input[placeholder="BCO_DEU_CON_CUO"]', 'con espacio');
      botonModal('Crear').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual([
          'El código solo admite letras, números y guion bajo',
          'El nombre es obligatorio',
        ]);
      });
      expect(modal()?.querySelector('input[placeholder="BCO_DEU_CON_CUO"]')?.getAttribute('aria-invalid')).toBe('true');
      expect(api.crear).not.toHaveBeenCalled();
      // Al corregir un campo, su mensaje desaparece.
      escribirModal('input[placeholder="BCO_DEU_CON_CUO"]', 'BCO_OK');
      TestBed.tick();
      expect(erroresModal()).toEqual(['El nombre es obligatorio']);
    });

    it('código duplicado (400): el modal se vuelve a abrir con lo escrito y el mensaje en el campo', async () => {
      await abrirYLlenar();
      api.crear.mockRejectedValueOnce(
        errorApi(400, {
          code: 'VALIDACION',
          errores: [{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }],
        }),
      );
      botonModal('Crear').click();
      await vi.waitFor(() => expect(api.crear).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual(['Ya existe una variable con ese código']);
      });
      expect((modal()?.querySelector('input[placeholder="BCO_DEU_CON_CUO"]') as HTMLInputElement).value).toBe(
        ' BCO_NUEVA ',
      );
      expect(mensajes()).toEqual([]);
      // Corrige el código y vuelve a crear.
      escribirModal('input[placeholder="BCO_DEU_CON_CUO"]', 'BCO_OTRA');
      api.crear.mockResolvedValue({ variable: NUEVA, loteId: LOTE_ID });
      botonModal('Crear').click();
      await vi.waitFor(() => expect(api.crear).toHaveBeenCalledTimes(2));
      await esperarSinModal();
      await vi.waitFor(() => expect(mensajes()).toContain('Variable creada'));
    });

    it('cancelar no llama a la API ni avisa', async () => {
      await abrirYLlenar();
      botonModal('Cancelar').click();
      await esperarSinModal();
      expect(api.crear).not.toHaveBeenCalled();
      expect(mensajes()).toEqual([]);
    });

    it('403: aviso de falta de permiso en la pantalla', async () => {
      await abrirYLlenar();
      api.crear.mockRejectedValue(errorApi(403, { code: 'SIN_PERMISO' }));
      botonModal('Crear').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('No tienes permiso para modificar el catálogo de variables.');
      });
    });
  });

  describe('editar', () => {
    async function abrirEdicion(id = 'a1') {
      await crear();
      botonFila(id, 'Editar').click();
      await esperarModal('Editar variable');
    }

    it('abre con los datos de la ficha y envía solo lo que cambió, con la versión leída', async () => {
      await abrirEdicion();
      expect((modal()?.querySelector('input[maxlength="80"]') as HTMLInputElement).value).toBe('BCO_DEU_CON_CUO');
      expect((modal()?.querySelector('textarea') as HTMLTextAreaElement).value).toBe(V_CUOTAS.descripcion);
      escribirModal('input[maxlength="200"]', '  Nombre corregido ');
      const guardada = { ...V_CUOTAS, nombre: 'Nombre corregido', version: 2 };
      api.editar.mockResolvedValue({ variable: guardada, loteId: LOTE_ID });
      botonModal('Guardar').click();
      await esperarSinModal();
      await vi.waitFor(() => expect(api.editar).toHaveBeenCalledWith('a1', { version: 1, nombre: 'Nombre corregido' }));
      await vi.waitFor(() => expect(mensajes()).toContain('Variable guardada'));
    });

    it('sin cambios no llama a la API y lo avisa en el modal', async () => {
      await abrirEdicion();
      botonModal('Guardar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual(['No hay cambios que guardar.']);
      });
      expect(api.editar).not.toHaveBeenCalled();
    });

    it('permite cambiar diccionario, tipo y estado', async () => {
      await abrirEdicion();
      const select = modal()?.querySelector('select') as HTMLSelectElement;
      select.value = String(Array.from(select.options).findIndex((o) => o.text === 'RENTA'));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      (modal()?.querySelectorAll('button[role="radio"]')[1] as HTMLButtonElement).click();
      (modal()?.querySelector('input[role="switch"]') as HTMLInputElement).click();
      api.editar.mockResolvedValue({ variable: { ...V_CUOTAS, version: 2 }, loteId: LOTE_ID });
      botonModal('Guardar').click();
      await vi.waitFor(() =>
        expect(api.editar).toHaveBeenCalledWith('a1', {
          version: 1,
          diccionario: 'RENTA',
          tipo: 'rango',
          activa: false,
        }),
      );
    });

    it('409: avisa «La variable cambió» y la lista queda con la ficha del servidor', async () => {
      await abrirEdicion();
      escribirModal('input[maxlength="200"]', 'Mi nombre');
      const delServidor = { ...V_CUOTAS, nombre: 'Nombre del servidor', version: 9 };
      api.editar.mockRejectedValue(errorApi(409, { code: 'CONFLICTO', servidor: delServidor }));
      botonModal('Guardar').click();
      await vi.waitFor(() => expect(mensajes().some((m) => m.startsWith('La variable cambió'))).toBe(true));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(celdas(fila('a1'))[1]).toBe('Nombre del servidor');
      });
      // Al volver a editar se parte de la versión del servidor.
      botonFila('a1', 'Editar').click();
      await esperarModal('Editar variable');
      expect((modal()?.querySelector('input[maxlength="200"]') as HTMLInputElement).value).toBe('Nombre del servidor');
    });

    it('409 con la ficha eliminada: informa que ya no existe', async () => {
      await abrirEdicion();
      escribirModal('input[maxlength="200"]', 'Mi nombre');
      api.editar.mockRejectedValue(errorApi(409, { code: 'CONFLICTO', servidor: null }));
      botonModal('Guardar').click();
      await vi.waitFor(() =>
        expect(mensajes()).toContain('La variable cambió: otro administrador la eliminó. Ya no está en el catálogo.'),
      );
      TestBed.tick();
      expect(el.querySelector('tr[data-id="a1"]')).toBeNull();
    });

    it('código duplicado al editar: el modal se vuelve a abrir con el error en el campo', async () => {
      await abrirEdicion();
      escribirModal('input[maxlength="80"]', 'CMF_MORA_90');
      api.editar.mockRejectedValue(
        errorApi(400, {
          code: 'VALIDACION',
          errores: [{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }],
        }),
      );
      botonModal('Guardar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual(['Ya existe una variable con ese código']);
      });
    });
  });

  describe('eliminar', () => {
    it('pide confirmación (con el código escapado) y, al confirmar, elimina con la versión leída', async () => {
      await crear();
      botonFila('b2', 'Eliminar').click();
      const m = await esperarModal('Eliminar variable');
      expect(limpio(m.querySelector('p'))).toContain('CMF_MORA_90');
      expect(api.eliminar).not.toHaveBeenCalled();
      api.eliminar.mockResolvedValue({ id: 'b2', loteId: LOTE_ID });
      botonModal('Eliminar').click();
      await esperarSinModal();
      await vi.waitFor(() => expect(api.eliminar).toHaveBeenCalledWith('b2', 3));
      await vi.waitFor(() => expect(mensajes()).toContain('Variable eliminada'));
      TestBed.tick();
      expect(el.querySelector('tr[data-id="b2"]')).toBeNull();
      expect(conteo()).toBe('2 variables');
    });

    it('cancelar no elimina nada', async () => {
      await crear();
      botonFila('b2', 'Eliminar').click();
      await esperarModal('Eliminar variable');
      botonModal('Cancelar').click();
      await esperarSinModal();
      expect(api.eliminar).not.toHaveBeenCalled();
      expect(filas()).toHaveLength(3);
    });

    it('409: avisa «La variable cambió» y no la elimina', async () => {
      await crear();
      botonFila('c3', 'Eliminar').click();
      await esperarModal('Eliminar variable');
      const delServidor = { ...V_RENTA, nombre: 'Cambiada', version: 2 };
      api.eliminar.mockRejectedValue(errorApi(409, { code: 'CONFLICTO', servidor: delServidor }));
      botonModal('Eliminar').click();
      await vi.waitFor(() => expect(mensajes().some((m) => m.startsWith('La variable cambió'))).toBe(true));
      TestBed.tick();
      expect(celdas(fila('c3'))[1]).toBe('Cambiada');
    });

    it('403: aviso de falta de permiso y la ficha sigue en la lista', async () => {
      await crear();
      botonFila('c3', 'Eliminar').click();
      await esperarModal('Eliminar variable');
      api.eliminar.mockRejectedValue(errorApi(403, { code: 'SIN_PERMISO' }));
      botonModal('Eliminar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('No tienes permiso para modificar el catálogo de variables.');
      });
      expect(filas()).toHaveLength(3);
    });
  });

  describe('pestañas', () => {
    const tabs = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const tecla = (key: string) => {
      tabs()
        .find((t) => t.tabIndex === 0)
        ?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      TestBed.tick();
    };

    it('«Variables» es la pestaña inicial y muestra lo de siempre; «Límites de barras» no se monta', async () => {
      await crear();
      expect(tabs().map((t) => [limpio(t), t.getAttribute('aria-selected')])).toEqual([
        ['Variables', 'true'],
        ['Límites de barras', 'false'],
      ]);
      expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1]);
      expect(el.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(tabs()[0]?.id);
      expect(botonPantalla('Nueva variable')).toBeDefined();
      expect(el.querySelector('app-limites-barras')).toBeNull();
    });

    it('un clic en «Límites de barras» cambia de panel y oculta «Nueva variable» y el buscador', async () => {
      await crear();
      tabs()[1]?.click();
      TestBed.tick();
      expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true']);
      expect(el.querySelector('app-limites-barras')).not.toBeNull();
      expect(el.querySelector('input[aria-label="Buscar por código, nombre o descripción"]')).toBeNull();
      expect(Array.from(el.querySelectorAll('button')).some((b) => limpio(b) === 'Nueva variable')).toBe(false);
      expect(el.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(tabs()[1]?.id);
      tabs()[0]?.click();
      TestBed.tick();
      expect(botonPantalla('Nueva variable')).toBeDefined();
    });

    it('las flechas izquierda y derecha cambian de pestaña dando la vuelta, y Inicio/Fin van a los extremos', async () => {
      await crear();
      document.body.appendChild(el);
      tecla('ArrowRight');
      expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true']);
      expect(document.activeElement).toBe(tabs()[1]);
      tecla('ArrowRight');
      expect(tabs()[0]?.getAttribute('aria-selected')).toBe('true');
      tecla('ArrowLeft');
      expect(tabs()[1]?.getAttribute('aria-selected')).toBe('true');
      tecla('Home');
      expect(tabs()[0]?.getAttribute('aria-selected')).toBe('true');
      tecla('End');
      expect(tabs()[1]?.getAttribute('aria-selected')).toBe('true');
      el.remove();
    });
  });
});

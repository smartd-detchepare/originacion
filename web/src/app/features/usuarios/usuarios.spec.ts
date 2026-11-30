import { Dialog } from '@angular/cdk/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { textoVisible } from '../../shared/texto-prueba';
import { ToastService } from '../../shared/toast/toast.service';
import { ErrorUsuarios, UsuariosApi } from './usuarios.api';
import { Usuarios } from './usuarios';
import { LISTA_DEMO, LOTE_ID, U_LUIS, U_PEDRO, respuestaLista, usuarioDemo } from './usuarios.testing';

describe('Usuarios (pantalla)', () => {
  const api = { listar: vi.fn(), crear: vi.fn(), editar: vi.fn() };
  let fixture: ComponentFixture<Usuarios>;
  let el: HTMLElement;
  let toast: ToastService;

  const limpio = textoVisible;
  const filas = () => Array.from(el.querySelectorAll<HTMLElement>('tbody tr'));
  const celdas = (fila: HTMLElement | undefined) =>
    Array.from(fila?.querySelectorAll('td') ?? []).map((c) => limpio(c));
  const fila = (id: string) => el.querySelector<HTMLElement>(`tr[data-id="${id}"]`) as HTMLElement;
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
  async function esperarModal(titulo: string): Promise<void> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(modal()?.querySelector('h3')?.textContent).toBe(titulo);
    });
  }
  async function esperarSinModal(): Promise<void> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(modal()).toBeNull();
    });
  }
  function escribirModal(selector: string, valor: string): void {
    const campo = modal()?.querySelector(selector) as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const erroresModal = () => Array.from(modal()?.querySelectorAll('.form-error') ?? []).map((e) => limpio(e));
  const CORREO = 'input[type="email"]';
  const NOMBRE = 'input[maxlength="200"]';

  async function asentar() {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(el.querySelector('[aria-busy="true"]')).toBeNull();
      expect(limpio(el)).not.toContain('Cargando usuarios');
    });
  }
  async function crear() {
    fixture = TestBed.createComponent(Usuarios);
    el = fixture.nativeElement as HTMLElement;
    await asentar();
  }
  const errorApi = (status: number, cuerpo: unknown) => new ErrorUsuarios(status, cuerpo);

  beforeEach(() => {
    vi.resetAllMocks();
    api.listar.mockResolvedValue(respuestaLista());
    TestBed.configureTestingModule({ providers: [{ provide: UsuariosApi, useValue: api }] });
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => TestBed.inject(Dialog).closeAll());

  describe('listado', () => {
    it('muestra nombre, correo, rol y estado de cada usuario, y el conteo', async () => {
      await crear();
      expect(filas().map((f) => celdas(f).slice(0, 4))).toEqual([
        ['Carla Muñoz', 'carla.munoz@demo.local', 'Lector', 'Inactivo'],
        ['Luis Pérez', 'luis.perez@demo.local', 'Admin', 'Activo'],
        ['Pedro Soto', 'pedro.soto@demo.local', 'Editor', 'Activo'],
      ]);
      expect(conteo()).toBe('3 usuarios');
    });

    it('la búsqueda filtra por nombre o correo y «Limpiar búsqueda» la quita', async () => {
      await crear();
      const input = el.querySelector('.search input') as HTMLInputElement;
      input.value = 'luis';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      TestBed.tick();
      expect(filas()).toHaveLength(1);
      expect(conteo()).toBe('1 usuario');
      input.value = 'nadie';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      TestBed.tick();
      expect(limpio(el)).toContain('Ningún usuario coincide con la búsqueda.');
      botonPantalla('Limpiar búsqueda').click();
      TestBed.tick();
      expect(filas()).toHaveLength(3);
    });

    it('si falla la carga ofrece reintentar', async () => {
      api.listar.mockRejectedValueOnce(new Error('red'));
      fixture = TestBed.createComponent(Usuarios);
      el = fixture.nativeElement as HTMLElement;
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('No se pudo cargar la lista de usuarios.');
      });
      botonPantalla('Reintentar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(filas()).toHaveLength(3);
      });
    });
  });

  describe('nuevo usuario', () => {
    async function abrirYLlenar() {
      await crear();
      botonPantalla('Nuevo usuario').click();
      await esperarModal('Nuevo usuario');
      escribirModal(CORREO, ' Nuevo@Demo.local ');
      escribirModal(NOMBRE, 'Nuevo Usuario');
    }

    it('crea con los datos del formulario, avisa y recarga la lista', async () => {
      await abrirYLlenar();
      const nuevo = usuarioDemo('n1', { correo: 'nuevo@demo.local', nombre: 'Nuevo Usuario' });
      api.crear.mockResolvedValue({ usuario: nuevo, loteId: LOTE_ID });
      api.listar.mockResolvedValue(respuestaLista([...LISTA_DEMO, nuevo]));
      botonModal('Crear').click();
      await esperarSinModal();
      await vi.waitFor(() => expect(api.crear).toHaveBeenCalled());
      expect(api.crear).toHaveBeenCalledWith({
        correo: 'nuevo@demo.local',
        nombre: 'Nuevo Usuario',
        rol: 'Lector',
        activo: true,
      });
      await vi.waitFor(() => expect(mensajes()).toContain('Usuario creado'));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(filas()).toHaveLength(4);
      });
    });

    it('valida contra el esquema: el modal sigue abierto con los mensajes y no llama a la API', async () => {
      await crear();
      botonPantalla('Nuevo usuario').click();
      await esperarModal('Nuevo usuario');
      escribirModal(CORREO, 'sin-arroba');
      botonModal('Crear').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual(['El correo no es válido', 'El nombre es obligatorio']);
      });
      expect(api.crear).not.toHaveBeenCalled();
      escribirModal(CORREO, 'ok@demo.local');
      TestBed.tick();
      expect(erroresModal()).toEqual(['El nombre es obligatorio']);
    });

    it('correo duplicado (409): vuelve a abrir la ficha con el mensaje en el correo y lo escrito', async () => {
      await abrirYLlenar();
      api.crear.mockRejectedValueOnce(errorApi(409, { code: 'CORREO_DUPLICADO', message: 'x' }));
      botonModal('Crear').click();
      await vi.waitFor(() => expect(api.crear).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual(['Ya existe un usuario con ese correo.']);
      });
      expect((modal()?.querySelector(NOMBRE) as HTMLInputElement).value).toBe('Nuevo Usuario');
      expect(mensajes()).toEqual([]);
    });

    it('cancelar no llama a la API', async () => {
      await abrirYLlenar();
      botonModal('Cancelar').click();
      await esperarSinModal();
      expect(api.crear).not.toHaveBeenCalled();
      expect(mensajes()).toEqual([]);
    });
  });

  describe('editar usuario', () => {
    async function abrir(id: string, titulo = 'Editar usuario') {
      await crear();
      botonFila(id, 'Editar').click();
      await esperarModal(titulo);
    }

    it('muestra el correo sin poder cambiarlo y envía solo lo que cambió con la versión', async () => {
      await abrir('pedro');
      const correo = modal()?.querySelector(CORREO) as HTMLInputElement;
      expect(correo.value).toBe('pedro.soto@demo.local');
      expect(correo.readOnly).toBe(true);
      escribirModal(NOMBRE, 'Pedro S.');
      api.editar.mockResolvedValue({ usuario: { ...U_PEDRO, nombre: 'Pedro S.', version: 3 }, loteId: LOTE_ID });
      botonModal('Guardar').click();
      await esperarSinModal();
      await vi.waitFor(() => expect(api.editar).toHaveBeenCalledWith('pedro', { version: 2, nombre: 'Pedro S.' }));
      await vi.waitFor(() => expect(mensajes()).toContain('Usuario guardado'));
    });

    it('sin cambios: avisa en la ficha y no llama a la API', async () => {
      await abrir('pedro');
      botonModal('Guardar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual(['No hay cambios que guardar.']);
      });
      expect(api.editar).not.toHaveBeenCalled();
    });

    it('desactivar: el switch de estado se envía como activo=false', async () => {
      await abrir('pedro');
      (modal()?.querySelector('input[role="switch"]') as HTMLInputElement).click();
      api.editar.mockResolvedValue({ usuario: { ...U_PEDRO, activo: false, version: 3 }, loteId: LOTE_ID });
      botonModal('Guardar').click();
      await vi.waitFor(() => expect(api.editar).toHaveBeenCalledWith('pedro', { version: 2, activo: false }));
    });

    it('último Admin (409): la ficha vuelve a abrirse con «Debe quedar al menos un Admin activo.»', async () => {
      await abrir('luis');
      (modal()?.querySelector('input[role="switch"]') as HTMLInputElement).click();
      api.editar.mockRejectedValueOnce(errorApi(409, { code: 'ULTIMO_ADMIN', message: 'x' }));
      botonModal('Guardar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(erroresModal()).toEqual(['Debe quedar al menos un Admin activo.']);
      });
      expect(U_LUIS.activo).toBe(true);
    });

    it('conflicto de versión (409): avisa que otro administrador lo cambió y recarga', async () => {
      await abrir('pedro');
      escribirModal(NOMBRE, 'Otro nombre');
      api.editar.mockRejectedValueOnce(errorApi(409, { code: 'CONFLICTO', servidor: { ...U_PEDRO, version: 5 } }));
      api.listar.mockResolvedValue(respuestaLista([{ ...U_PEDRO, nombre: 'Del servidor', version: 5 }]));
      botonModal('Guardar').click();
      await esperarSinModal();
      await vi.waitFor(() => expect(mensajes().join(' ')).toContain('otro administrador lo modificó'));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(celdas(filas()[0])[0]).toBe('Del servidor');
      });
    });

    it('403: deja un aviso fijo de falta de permiso', async () => {
      await abrir('pedro');
      escribirModal(NOMBRE, 'Otro nombre');
      api.editar.mockRejectedValueOnce(errorApi(403, { code: 'PROHIBIDO' }));
      botonModal('Guardar').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('No tienes permiso para modificar los usuarios.');
      });
    });

    it('un error inesperado avisa con un mensaje genérico', async () => {
      await abrir('pedro');
      escribirModal(NOMBRE, 'Otro nombre');
      api.editar.mockRejectedValueOnce(new Error('red'));
      botonModal('Guardar').click();
      await vi.waitFor(() => expect(mensajes()).toContain('No se pudo guardar el cambio. Inténtalo de nuevo.'));
    });
  });
});

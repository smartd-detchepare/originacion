import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROVIDERS_AUTH_FAKE } from '../../core/auth/auth.testing';
import { textoVisible } from '../../shared/texto-prueba';
import { ConfiguracionApi } from '../../state/configuracion.api';
import { AHORA_DEMO, R_RENTA } from '../../state/configuracion.testing';
import { VariablesApi } from './variables.api';
import { Variables } from './variables';
import { ESPERA_BUSQUEDA_MS } from './variables.store';
import { C_MORA, columnaDemo, respuestaLista } from './variables.testing';

describe('Variables (pantalla)', () => {
  const api = { listar: vi.fn() };
  const apiConfiguracion = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  let fixture: ComponentFixture<Variables>;
  let el: HTMLElement;

  const limpio = textoVisible;
  const filas = () => Array.from(el.querySelectorAll<HTMLElement>('tbody tr'));
  const celdas = (fila: HTMLElement | undefined) =>
    Array.from(fila?.querySelectorAll('td') ?? []).map((c) => limpio(c));
  const conteo = () => limpio(el.querySelector('.result-count'));
  const botonPantalla = (texto: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => limpio(b) === texto) as HTMLButtonElement;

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
  function elegirTablon(etiqueta: string) {
    const select = el.querySelector('select[aria-label="Tablón"]') as HTMLSelectElement;
    select.value = String(Array.from(select.options).findIndex((o) => o.text === etiqueta));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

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
  });

  afterEach(() => {
    TestBed.inject(Dialog).closeAll();
    vi.useRealTimers();
  });

  describe('listado', () => {
    it('muestra las columnas con su tablón, tipo, anulable, descripción y fecha; los nulos salen como «—»', async () => {
      await crear();
      expect(Array.from(el.querySelectorAll('thead th')).map((t) => limpio(t))).toEqual([
        'Código',
        'Tablón',
        'Restricción',
        'Novedad',
        'Tipo de dato',
        'Anulable',
        'Descripción',
        'Fecha de carga',
      ]);
      expect(filas().map((f) => celdas(f))).toEqual([
        [
          'BCO_DEU_CON_CUO',
          'BANCO',
          'Sí',
          'Sí',
          'INT64',
          'No',
          'Saldo de deuda de consumo con cuotas en el banco',
          '10-07-2026',
        ],
        ['CMF_MORA_90', 'CMF', '— No', '— No', '—', '—', '—', '—'],
        ['REN_PROM_6M', 'RENTA', '— No', '— No', 'FLOAT64', 'Sí', 'Descripción de REN_PROM_6M', '10-07-2026'],
      ]);
    });

    it('con uso muestra el check (svg decorativo y «Sí» para lectores); sin uso, el guion', async () => {
      api.listar.mockResolvedValue(
        respuestaLista([columnaDemo('CMF', 'SOLO_RESTR', { enRestriccion: true }), columnaDemo('CMF', 'SIN_USO')]),
      );
      await crear();
      const [conUso, sinUso] = filas().map((f) => Array.from(f.querySelectorAll('td')).slice(2, 4));
      expect(conUso?.[0]?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
      expect(conUso?.[0]?.querySelector('.sr-only')?.textContent).toBe('Sí');
      expect(conUso?.[1]?.querySelector('svg')).toBeNull();
      expect(conUso?.[1]?.querySelector('.sr-only')?.textContent).toBe('No');
      expect(sinUso?.every((c) => c.querySelector('svg') === null && limpio(c) === '— No')).toBe(true);
    });

    it('la fecha de carga se muestra en America/Santiago', async () => {
      api.listar.mockResolvedValue(
        respuestaLista([columnaDemo('CMF', 'X', { fechaCarga: '2026-07-11T02:00:00.000Z' })]),
      );
      await crear();
      expect(celdas(filas()[0])[7]).toBe('10-07-2026');
    });

    it('es de solo lectura: sin «Nueva variable», «Editar», «Eliminar» ni switches', async () => {
      await crear();
      expect(botonPantalla('Nueva variable')).toBeUndefined();
      expect(botonPantalla('Editar')).toBeUndefined();
      expect(botonPantalla('Eliminar')).toBeUndefined();
      expect(el.querySelector('input[role="switch"]')).toBeNull();
      expect(el.querySelector('tbody button')).toBeNull();
    });

    it('el conteo muestra «N columnas» sin filtros y «N de TOTAL columnas» con filtro', async () => {
      await crear();
      expect(conteo()).toBe('3 columnas');
      api.listar.mockResolvedValue(respuestaLista([C_MORA]));
      elegirTablon('CMF (3)');
      await vi.waitFor(() => {
        TestBed.tick();
        expect(conteo()).toBe('1 de 9 columnas');
      });
    });

    it('un texto con marcas HTML se muestra como texto', async () => {
      api.listar.mockResolvedValue(respuestaLista([columnaDemo('CMF', 'X1', { descripcion: '<b>Negrita</b>' })]));
      await crear();
      expect(filas()[0]?.querySelector('b')).toBeNull();
      expect(filas()[0]?.querySelectorAll('td')[6]?.textContent?.trim()).toBe('<b>Negrita</b>');
    });

    it('el filtro por tablón ofrece «Todos los tablones» y cada tablón con su conteo, y pide tabla=CMF', async () => {
      await crear();
      const select = el.querySelector('select[aria-label="Tablón"]') as HTMLSelectElement;
      expect(Array.from(select.options).map((o) => o.text)).toEqual([
        'Todos los tablones',
        'BANCO (2)',
        'CMF (3)',
        'RENTA (4)',
      ]);
      api.listar.mockResolvedValue(respuestaLista([C_MORA]));
      elegirTablon('CMF (3)');
      await vi.waitFor(() => {
        TestBed.tick();
        expect(api.listar).toHaveBeenLastCalledWith({ tabla: 'CMF' });
        expect(filas()).toHaveLength(1);
      });
      expect(celdas(filas()[0])[0]).toBe('CMF_MORA_90');
    });

    it('el filtro «Uso» ofrece sus cinco opciones y pide uso=sin', async () => {
      await crear();
      const select = el.querySelector('select[aria-label="Uso"]') as HTMLSelectElement;
      expect(Array.from(select.options).map((o) => o.text)).toEqual([
        'Todos los usos',
        'Con uso',
        'Sin uso',
        'En restricción',
        'En novedad',
      ]);
      api.listar.mockResolvedValue(respuestaLista([C_MORA]));
      select.value = String(Array.from(select.options).findIndex((o) => o.text === 'Sin uso'));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(api.listar).toHaveBeenLastCalledWith({ uso: 'sin' });
        expect(filas()).toHaveLength(1);
      });
    });

    it('la búsqueda espera a que se deje de escribir y luego pide q a la API', async () => {
      await crear();
      vi.useFakeTimers();
      const input = el.querySelector('.search input') as HTMLInputElement;
      expect(input.getAttribute('aria-label')).toBe('Buscar por columna o descripción');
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
      elegirTablon('CMF (3)');
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('No hay columnas que coincidan con la búsqueda.');
      });
      api.listar.mockResolvedValue(respuestaLista());
      botonPantalla('Limpiar filtros').click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(filas()).toHaveLength(3);
      });
      expect(api.listar).toHaveBeenLastCalledWith({});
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
      expect(el.querySelector('input[aria-label="Buscar por columna o descripción"]')).not.toBeNull();
      expect(el.querySelector('app-limites-barras')).toBeNull();
    });

    it('un clic en «Límites de barras» cambia de panel y oculta el buscador', async () => {
      await crear();
      tabs()[1]?.click();
      TestBed.tick();
      expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true']);
      expect(el.querySelector('app-limites-barras')).not.toBeNull();
      expect(el.querySelector('input[aria-label="Buscar por columna o descripción"]')).toBeNull();
      expect(el.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(tabs()[1]?.id);
      tabs()[0]?.click();
      TestBed.tick();
      expect(el.querySelector('input[aria-label="Buscar por columna o descripción"]')).not.toBeNull();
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

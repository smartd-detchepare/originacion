import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR, USUARIO_LECTOR } from '../../core/auth/auth.testing';
import { textoVisible } from '../../shared/texto-prueba';
import { ConfiguracionApi } from '../../state/configuracion.api';
import { Reloj } from '../../shared/reloj/reloj';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { conVersion, MIE_10_00, PROCESO } from '../../state/configuracion.testing';
import { Novedades } from './novedades';
import { respuestaConNovedades } from './novedades.testing';

describe('Novedades (pantalla)', () => {
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  let store: ConfiguracionStore;
  let auth: AuthFake;
  let fixture: ComponentFixture<Novedades>;
  let el: HTMLElement;

  const limpio = textoVisible;
  const dic = () => Array.from(el.querySelectorAll('tr.dic')).map((t) => limpio(t));
  const nombres = () => Array.from(el.querySelectorAll('app-fila-novedad[data-item] .code')).map((t) => limpio(t));
  const fila = (id: string) => el.querySelector(`app-fila-novedad[data-item="${id}"]`) as HTMLElement;
  const boton = (texto: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim().startsWith(texto)) as HTMLButtonElement;
  const conteo = () => limpio(el.querySelector('.result-count'));
  async function escribir(texto: string) {
    const input = el.querySelector('.search input') as HTMLInputElement;
    input.value = texto;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  }
  async function crear(usuario = USUARIO_EDITOR) {
    auth.fijarUsuario(usuario);
    await store.cargar();
    fixture = TestBed.createComponent(Novedades);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  beforeEach(() => {
    api.leer.mockReset().mockResolvedValue(respuestaConNovedades());
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE, { provide: ConfiguracionApi, useValue: api }],
    });
    auth = TestBed.inject(AuthFake);
    store = TestBed.inject(ConfiguracionStore);
    TestBed.inject(Reloj).fijar(MIE_10_00);
  });

  it('con el proceso detenido atenúa la lista (clase lista-detenida); activo, no', async () => {
    await crear();
    const lista = () => el.querySelector('.mt-3\\.5');
    expect(lista()?.classList.contains('lista-detenida')).toBe(false);
    store.aplicarSync([conVersion(PROCESO, 5, { activo: false, hasta: null })]);
    await fixture.whenStable();
    expect(lista()?.classList.contains('lista-detenida')).toBe(true);
    // el filtro (fuera de la lista) sigue usable
    expect(el.querySelector('ui-filtro')?.closest('.lista-detenida')).toBeNull();
    store.aplicarSync([conVersion(PROCESO, 6, { activo: true, hasta: null })]);
    await fixture.whenStable();
    expect(lista()?.classList.contains('lista-detenida')).toBe(false);
  });

  it('no dibuja la tabla mientras la configuración no se ha cargado', async () => {
    fixture = TestBed.createComponent(Novedades);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(el.querySelectorAll('app-fila-novedad[data-item]').length).toBe(0);
  });

  it('muestra solo novedades, agrupadas por diccionario con "N de M activas" y las cabeceras del prototipo', async () => {
    await crear();
    expect(Array.from(el.querySelectorAll('th')).map((t) => limpio(t))).toEqual([
      'Activa',
      'Variable',
      'Uso',
      'Condición de cambio',
    ]);
    expect(dic()).toEqual([
      'BANCO Deuda en el banco · 2 de 2 activas',
      'CMF Deuda en el sistema financiero · 1 de 2 activas',
      'ESTRATEGIA Variables de filtros y modelos · 0 de 1 activas',
      'COMERCIAL Datos comerciales · 1 de 1 activas',
      'RENTA Diccionario de renta · 0 de 1 activas',
    ]);
    expect(el.querySelectorAll('app-fila-novedad[data-item]').length).toBe(7);
    expect(el.querySelector('[data-item="r_renta_min"]')).toBeNull();
    expect(conteo()).toBe('Mostrando 7 de 7');
  });

  it('editar un rango llama a store.aplicar y marca el ítem como cambiado', async () => {
    await crear();
    const aplicar = vi.spyOn(store, 'aplicar');
    const campo = fila('n_BCO_DEU_CON_CUO').querySelector('input[type="number"]') as HTMLInputElement;
    campo.value = '800';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    expect(aplicar).toHaveBeenCalledWith('n_BCO_DEU_CON_CUO', { on: true, monto: 800000, meses: 1 });
    await fixture.whenStable();
    expect(store.dirtyIds()).toEqual(['n_BCO_DEU_CON_CUO']);
    expect(fila('n_BCO_DEU_CON_CUO').classList.contains('dirty')).toBe(true);
    expect(fila('n_BCO_DEU_TAR_D')).toBeNull();
  });

  it('el switch actualiza el conteo del diccionario y los contadores de estado', async () => {
    await crear();
    (fila('n_BCO_DEU_CON_TAR_D').querySelector('input[role="switch"]') as HTMLInputElement).click();
    await fixture.whenStable();
    expect(dic()[0]).toBe('BANCO Deuda en el banco · 1 de 2 activas');
    expect(fila('n_BCO_DEU_CON_TAR_D').classList.contains('off')).toBe(true);
    const segmentos = Array.from(el.querySelectorAll('ui-filtro .segctl button')).map((b) => limpio(b));
    expect(segmentos).toEqual(['Todas 7', 'Activas 3', 'Inactivas 4']);
  });

  it('el Lector ve todo con los controles deshabilitados y no puede editar', async () => {
    await crear(USUARIO_LECTOR);
    const controles = Array.from(el.querySelectorAll<HTMLInputElement>('app-fila-novedad[data-item] input')).filter(
      (c) => !c.closest('ui-info-pop'),
    );
    expect(controles.length).toBeGreaterThan(7);
    expect(controles.every((c) => c.disabled)).toBe(true);
    (fila('n_BCO_DEU_CON_TAR_D').querySelector('input[role="switch"]') as HTMLInputElement).click();
    expect(store.dirtyIds()).toEqual([]);
  });

  describe('filtros', () => {
    it('la búsqueda filtra por variable o por uso y muestra el chip', async () => {
      await crear();
      await escribir('cmf_deu');
      expect(nombres()).toEqual(['CMF_DEU_CRE_CON', 'CMF_DEU_COM_1']);
      expect(conteo()).toBe('Mostrando 2 de 7');
      expect(limpio(el.querySelector('.afilter'))).toBe('“cmf_deu”');
      await escribir('Recálculo');
      expect(nombres()).toEqual(['BCO_DEU_CON_CUO', 'BCO_DEU_CON_TAR_D']);
    });

    it('el estado filtra por activas e inactivas', async () => {
      await crear();
      boton('Inactivas').click();
      await fixture.whenStable();
      expect(nombres()).toEqual(['CMF_DEU_CRE_CON', 'EST_SEGMENTO', 'REN_NUEVA']);
      expect(dic()).toEqual([
        'CMF Deuda en el sistema financiero · 0 de 1 activas',
        'ESTRATEGIA Variables de filtros y modelos · 0 de 1 activas',
        'RENTA Diccionario de renta · 0 de 1 activas',
      ]);
    });

    it('las categorías son los diccionarios, con descripción y conteo activas/total', async () => {
      await crear();
      boton('Categoría').click();
      await fixture.whenStable();
      const opciones = Array.from(el.querySelectorAll('.fsel-opt')).map((o) => limpio(o.querySelector('.fsel-lbl')));
      expect(opciones).toEqual([
        'BANCO Deuda en el banco 2/2',
        'CMF Deuda en el sistema financiero 1/2',
        'ESTRATEGIA Variables de filtros y modelos 0/1',
        'COMERCIAL Datos comerciales 1/1',
        'RENTA Diccionario de renta 0/1',
        'ADICIONAL Diccionario adicional 0/0',
      ]);
      (el.querySelectorAll('.fsel-only')[3] as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(nombres()).toEqual(['COM_PRODUCTOS']);
      expect(conteo()).toBe('Mostrando 1 de 7');
    });

    it('búsqueda, categoría y estado se combinan, y "Limpiar filtros" los quita todos', async () => {
      await crear();
      boton('Activas').click();
      await escribir('deu');
      expect(nombres()).toEqual(['BCO_DEU_CON_CUO', 'BCO_DEU_CON_TAR_D', 'CMF_DEU_COM_1']);
      boton('Categoría').click();
      await fixture.whenStable();
      (el.querySelectorAll('.fsel-opt input')[0] as HTMLInputElement).click(); // saca BANCO
      await fixture.whenStable();
      expect(nombres()).toEqual(['CMF_DEU_COM_1']);
      await escribir('zzz');
      expect(limpio(el.querySelector('.empty'))).toBe(
        'No hay variables que coincidan con los filtros. Limpiar filtros',
      );
      boton('Limpiar filtros').click();
      await fixture.whenStable();
      expect(nombres().length).toBe(7);
      expect(el.querySelector('.afilters')).toBeNull();
    });

    it('sin categorías elegidas ofrece "Ver todas"', async () => {
      await crear();
      boton('Categoría').click();
      await fixture.whenStable();
      boton('Ninguna').click();
      await fixture.whenStable();
      expect(limpio(el.querySelector('.empty'))).toBe('No hay categorías seleccionadas. Ver todas');
      boton('Ver todas').click();
      await fixture.whenStable();
      expect(nombres().length).toBe(7);
    });
  });
});

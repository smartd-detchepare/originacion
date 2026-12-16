import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AuthFake,
  PROVIDERS_AUTH_FAKE,
  USUARIO_ADMIN,
  USUARIO_EDITOR,
  USUARIO_LECTOR,
} from '../../core/auth/auth.testing';
import { ConfiguracionApi } from '../../state/configuracion.api';
import { PublicacionApi } from '../../state/publicacion.api';
import { Reloj } from '../../shared/reloj/reloj';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { conVersion, MIE_10_00, PROCESO } from '../../state/configuracion.testing';
import { textoVisible } from '../../shared/texto-prueba';
import { Restricciones } from './restricciones';
import { respuestaConRestricciones } from './restricciones.testing';

describe('Restricciones (pantalla)', () => {
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  const apiPublicacion = { sinTraduccion: vi.fn(), where: vi.fn() };
  let store: ConfiguracionStore;
  let auth: AuthFake;
  let fixture: ComponentFixture<Restricciones>;
  let el: HTMLElement;

  const limpio = textoVisible;
  const plano = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();
  const titulos = () => Array.from(el.querySelectorAll('.group-title')).map((t) => limpio(t));
  const nombres = () => Array.from(el.querySelectorAll('.card-title')).map((t) => limpio(t));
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
    fixture = TestBed.createComponent(Restricciones);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  beforeEach(() => {
    api.leer.mockReset().mockResolvedValue(respuestaConRestricciones());
    apiPublicacion.sinTraduccion.mockReset().mockResolvedValue({ ids: [] });
    apiPublicacion.where.mockReset().mockResolvedValue({
      fecha: '2026-07-10',
      generado_en: '2026-07-11T02:30:00Z', // 22:30 del 10-jul en Santiago (UTC-4)
      sql: 'WHERE\n  RENTA.RTA_FINAL_MONTO >= 2200000\n',
      avisos: ['Aviso de prueba'],
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        ...PROVIDERS_AUTH_FAKE,
        { provide: ConfiguracionApi, useValue: api },
        { provide: PublicacionApi, useValue: apiPublicacion },
      ],
    });
    auth = TestBed.inject(AuthFake);
    store = TestBed.inject(ConfiguracionStore);
    TestBed.inject(Reloj).fijar(MIE_10_00);
  });

  afterEach(() => TestBed.inject(Dialog).closeAll());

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

  it('pasa "No se publica al proceso" solo a las tarjetas cuyo id vino del endpoint', async () => {
    apiPublicacion.sinTraduccion.mockResolvedValue({ ids: ['r_norm'] });
    await crear();
    const tarjeta = (id: string) => el.querySelector(`app-tarjeta-regla[data-item="${id}"], [data-item="${id}"]`);
    expect(apiPublicacion.sinTraduccion).toHaveBeenCalledTimes(1);
    expect(tarjeta('r_norm')?.textContent).toContain('No se publica al proceso');
    expect(tarjeta('r_renta_min')?.textContent).not.toContain('No se publica al proceso');
  });

  it('si el endpoint falla no muestra el aviso y la pantalla sigue funcionando', async () => {
    apiPublicacion.sinTraduccion.mockRejectedValue(new Error('caído'));
    await crear();
    expect(el.textContent).not.toContain('No se publica al proceso');
    expect(el.querySelectorAll('app-tarjeta-regla').length).toBeGreaterThan(0);
  });

  it('no dibuja tarjetas mientras la configuración no se ha cargado', async () => {
    fixture = TestBed.createComponent(Restricciones);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(el.querySelectorAll('app-tarjeta-regla').length).toBe(0);
  });

  it('agrupa las reglas con "N de M activas" y los títulos del prototipo, en su orden', async () => {
    await crear();
    expect(titulos()).toEqual([
      'Renta 1 de 1 activas',
      'Comportamiento CMF (sistema financiero) 1 de 2 activas',
      'CMF semanal 0 de 1 activas',
      'Comportamiento interno BICE 0 de 1 activas',
    ]);
    expect(titulos().some((t) => t.includes('Políticas') || t.includes('Perfil'))).toBe(false);
    expect(el.querySelectorAll('app-tarjeta-regla').length).toBe(5);
    expect(conteo()).toBe('Mostrando 5 de 5');
  });

  it('editar un control llama a store.aplicar: el conteo del grupo, los KPI y la marca de cambio se actualizan', async () => {
    await crear();
    const aplicar = vi.spyOn(store, 'aplicar');
    const pep = el.querySelector('[data-item="r_norm"]') as HTMLElement;
    (pep.querySelector('input[role="switch"]') as HTMLInputElement).click();
    expect(aplicar).toHaveBeenCalledWith('r_norm', { on: true, value: true });
    await fixture.whenStable();
    expect(store.dirtyIds()).toEqual(['r_norm']);
    expect(pep.classList.contains('dirty')).toBe(true);
    expect(titulos()).toContain('Comportamiento interno BICE 1 de 1 activas');
    // el filtro por estado de los conteos también lo ve
    expect(limpio(boton('Activas'))).toBe('Activas 3');
  });

  it('el Lector ve todo con los controles deshabilitados y no puede editar', async () => {
    await crear(USUARIO_LECTOR);
    const controles = Array.from(
      el.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
        'app-tarjeta-regla input, app-tarjeta-regla select, app-tarjeta-regla button',
      ),
    ).filter((c) => !c.closest('ui-info-pop'));
    expect(controles.length).toBeGreaterThan(6);
    expect(controles.every((c) => c.disabled)).toBe(true);
    (el.querySelector('[data-item="r_norm"] input[role="switch"]') as HTMLInputElement).click();
    expect(store.dirtyIds()).toEqual([]);
  });

  describe('filtros', () => {
    it('la búsqueda filtra por nombre o por variable y muestra el chip de filtro aplicado', async () => {
      await crear();
      await escribir('cast_cmf');
      expect(nombres()).toEqual(['Castigo directo CMF']);
      expect(conteo()).toBe('Mostrando 1 de 5');
      expect(limpio(el.querySelector('.afilter'))).toBe('“cast_cmf”');
      await escribir('renta');
      expect(nombres()).toEqual(['Renta mínima prospecto']);
    });

    it('el estado filtra por activas e inactivas y los contadores suman el total', async () => {
      await crear();
      const segmentos = Array.from(el.querySelectorAll('ui-filtro .segctl button')).map((b) => limpio(b));
      expect(segmentos).toEqual(['Todas 5', 'Activas 2', 'Inactivas 3']);
      boton('Inactivas').click();
      await fixture.whenStable();
      expect(nombres()).toEqual(['Moroso directo CMF', 'Castigo CMF semanal', 'Normalización']);
      expect(conteo()).toBe('Mostrando 3 de 5');
      expect(titulos()).toEqual([
        'Comportamiento CMF (sistema financiero) 0 de 1 activas',
        'CMF semanal 0 de 1 activas',
        'Comportamiento interno BICE 0 de 1 activas',
      ]);
    });

    it('las categorías filtran y muestran sus conteos activas/total', async () => {
      await crear();
      boton('Categoría').click();
      await fixture.whenStable();
      const opciones = Array.from(el.querySelectorAll('.fsel-opt')).map((o) => limpio(o.querySelector('.fsel-lbl')));
      expect(opciones).toEqual([
        'Renta 1/1',
        'Comportamiento CMF (sistema financiero) 1/2',
        'CMF semanal 0/1',
        'Comportamiento interno BICE 0/1',
      ]);
      boton('Solo esta').click();
      await fixture.whenStable();
      expect(nombres()).toEqual(['Renta mínima prospecto']);
      expect(conteo()).toBe('Mostrando 1 de 5');
    });

    it('búsqueda, categoría y estado se combinan, y "Limpiar filtros" los quita todos', async () => {
      await crear();
      boton('Inactivas').click();
      await escribir('cast');
      expect(nombres()).toEqual(['Castigo CMF semanal']); // inactiva y con "cast"; el castigo directo está activo
      boton('Categoría').click();
      await fixture.whenStable();
      (el.querySelectorAll('.fsel-opt input')[2] as HTMLInputElement).click(); // saca "CMF semanal"
      await fixture.whenStable();
      expect(nombres()).toEqual([]);
      expect(limpio(el.querySelector('.empty'))).toBe(
        'No hay restricciones que coincidan con los filtros. Limpiar filtros',
      );
      boton('Limpiar filtros').click();
      await fixture.whenStable();
      expect(nombres().length).toBe(5);
      expect(conteo()).toBe('Mostrando 5 de 5');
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
      expect(nombres().length).toBe(5);
    });
  });

  describe('Ver reglas aplicadas', () => {
    const dibujar = async () => {
      TestBed.tick();
      await Promise.resolve();
      TestBed.tick();
    };
    const modal = () => document.querySelector('ui-modal') as HTMLElement | null;

    it('muestra el conteo en el botón (solo las reglas activas)', async () => {
      await crear();
      expect(limpio(boton('Ver reglas aplicadas'))).toBe('Ver reglas aplicadas 2');
    });

    it('abre "Reglas aplicadas" con un chip por condición, separados por "Y", e indica los cambios sin guardar', async () => {
      await crear();
      boton('Ver reglas aplicadas').click();
      await dibujar();
      expect(limpio(modal()?.querySelector('h3'))).toBe('Reglas aplicadas');
      expect(plano(modal()?.querySelector('p'))).toBe('Se excluye el RUT si cumple todas estas 2 condiciones.');
      expect(Array.from(modal()?.querySelectorAll('.rule-tag') ?? []).map((t) => t.textContent)).toEqual([
        'Renta mínima prospecto < $2.200.000',
        'Castigo directo CMF · 6M > $0',
      ]);
      expect(modal()?.querySelectorAll('.rule-and').length).toBe(1);
      expect(modal()?.querySelector('textarea')).toBeNull();
    });

    it('incluye los cambios del borrador y avisa que no están guardados', async () => {
      await crear();
      store.aplicar('r_norm', { on: true, value: true });
      boton('Ver reglas aplicadas').click();
      await dibujar();
      expect(plano(modal()?.querySelector('p'))).toBe(
        'Se excluye el RUT si cumple todas estas 3 condiciones. Incluye los cambios que aún no guardas.',
      );
      expect(Array.from(modal()?.querySelectorAll('.rule-tag') ?? []).map((t) => t.textContent)).toContain(
        'Normalización',
      );
    });

    it('sin reglas activas dice que todos los RUT pasan a novedades', async () => {
      await crear();
      for (const id of ['r_renta_min', 'r_cast_dir_cmf']) {
        const data = store.draft()[id];
        if (data && 'on' in data) {
          store.aplicar(id, { ...data, on: false });
        }
      }
      boton('Ver reglas aplicadas').click();
      await dibujar();
      expect(limpio(modal()?.querySelector('.rule-empty'))).toBe(
        'Sin restricciones activas: todos los RUT pasan a novedades.',
      );
      expect(plano(modal()?.querySelector('p'))).toContain('0 condiciones');
    });
    describe('Ver SQL (solo Admin)', () => {
      const interruptor = () => modal()?.querySelector('ui-switch input[role=switch]') as HTMLButtonElement | null;
      const abrir = async (usuario = USUARIO_ADMIN) => {
        await crear(usuario);
        boton('Ver reglas aplicadas').click();
        await dibujar();
      };

      it('el Editor no ve el interruptor ni pide el SQL', async () => {
        await abrir(USUARIO_EDITOR);
        expect(interruptor()).toBeNull();
        expect(modal()?.querySelector('textarea')).toBeNull();
        expect(apiPublicacion.where).not.toHaveBeenCalled();
      });

      it('el Admin ve el interruptor; al encenderlo muestra el SQL en un textarea de solo lectura y los avisos', async () => {
        await abrir();
        expect(interruptor()).not.toBeNull();
        expect(modal()?.querySelector('textarea')).toBeNull();
        interruptor()?.click();
        await dibujar();
        await dibujar();
        const area = modal()?.querySelector('textarea') as HTMLTextAreaElement;
        expect(area.readOnly).toBe(true);
        expect(area.getAttribute('aria-label')).toBe('SQL del filtro de restricciones');
        expect(area.value).toContain('RENTA.RTA_FINAL_MONTO >= 2200000');
        expect(plano(modal()?.querySelector('.sql-nota'))).toBe(
          'Es el WHERE de la última configuración guardada, generado el 10-07-2026 22:30. No incluye los cambios sin guardar.',
        );
        expect(plano(modal()?.querySelector('.sql-avisos'))).toBe('Aviso de prueba');
        expect(apiPublicacion.where).toHaveBeenCalledTimes(1);
      });

      it('si aún no hay guardados (SQL armado al vuelo) lo dice en la nota', async () => {
        apiPublicacion.where.mockResolvedValue({
          fecha: '2026-07-10',
          generado_en: null,
          sql: 'WHERE\n  TRUE\n',
          avisos: [],
        });
        await abrir();
        interruptor()?.click();
        await dibujar();
        await dibujar();
        expect(plano(modal()?.querySelector('.sql-nota'))).toBe(
          'Aún no hay un guardado registrado: este WHERE se armó ahora con lo publicado (10-07-2026). No incluye los cambios sin guardar.',
        );
      });

      it('Copiar escribe el SQL en el portapapeles y el botón dice "Copiado"', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        try {
          await abrir();
          interruptor()?.click();
          await dibujar();
          await dibujar();
          const copiar = Array.from(modal()?.querySelectorAll('button') ?? []).find(
            (b) => b.textContent?.trim() === 'Copiar',
          ) as HTMLButtonElement;
          copiar.click();
          await dibujar();
          await dibujar();
          expect(writeText).toHaveBeenCalledWith(expect.stringContaining('RENTA.RTA_FINAL_MONTO'));
          expect(plano(modal()?.querySelector('.sql-pie button'))).toBe('Copiado');
        } finally {
          vi.unstubAllGlobals();
        }
      });

      it('si la petición falla dice que no se pudo obtener el SQL', async () => {
        apiPublicacion.where.mockRejectedValue(new Error('boom'));
        await abrir();
        interruptor()?.click();
        await dibujar();
        await dibujar();
        expect(plano(modal()?.querySelector('.sql-error'))).toBe('No se pudo obtener el SQL.');
        expect(modal()?.querySelector('textarea')).toBeNull();
      });
    });
  });
});

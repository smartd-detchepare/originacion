import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Reloj } from '../../shared/reloj/reloj';
import { textoVisible } from '../../shared/texto-prueba';
import { MIE_10_00 } from '../../state/configuracion.testing';
import { ActividadApi } from './actividad.api';
import { Actividad } from './actividad';
import { ESPERA_BUSQUEDA_MS } from './actividad.store';
import { EJECUCION_DEMO, SESION_DEMO, eventoDemo, paginaDemo, resumenDemo } from './actividad.testing';

describe('Actividad (pantalla)', () => {
  const api = { resumen: vi.fn(), listar: vi.fn(), listarTodos: vi.fn() };
  let fixture: ComponentFixture<Actividad>;
  let el: HTMLElement;

  const limpio = textoVisible;
  const kpis = () =>
    Array.from(el.querySelectorAll('ui-kpi')).map((k) => ({
      etiqueta: limpio(k.querySelector('.kpi-label')),
      numero: limpio(k.querySelector('.kpi-num')),
      de: limpio(k.querySelector('.kpi-of')),
      pie: limpio(k.querySelector('.kpi-foot')),
    }));
  const filas = () => Array.from(el.querySelectorAll<HTMLElement>('tbody tr'));
  const celdas = (fila: HTMLElement | undefined) =>
    Array.from(fila?.querySelectorAll('td') ?? []).map((c) => limpio(c));
  const conteo = () => limpio(el.querySelector('.result-count'));
  const boton = (texto: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => limpio(b) === texto) as HTMLButtonElement;
  const selector = (etiqueta: string) => el.querySelector(`select[aria-label="${etiqueta}"]`) as HTMLSelectElement;
  const ultimaConsulta = () => api.listar.mock.lastCall?.[0];

  async function asentar() {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(el.querySelector('[aria-busy="true"], .cargando')).toBeNull();
      expect(limpio(el)).not.toContain('Cargando actividad');
    });
  }
  async function crear() {
    fixture = TestBed.createComponent(Actividad);
    el = fixture.nativeElement as HTMLElement;
    await asentar();
  }
  async function elegir(etiqueta: string, texto: string) {
    const s = selector(etiqueta);
    s.value = String(Array.from(s.options).findIndex((o) => o.text === texto));
    s.dispatchEvent(new Event('change', { bubbles: true }));
    await asentar();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    api.resumen.mockImplementation((desde: string, hasta: string) => Promise.resolve(resumenDemo(desde, hasta)));
    api.listar.mockResolvedValue(paginaDemo([eventoDemo('a')], 1));
    api.listarTodos.mockResolvedValue([]);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), { provide: ActividadApi, useValue: api }] });
    TestBed.inject(Reloj).fijar(MIE_10_00); // miércoles 15-07-2026
  });

  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('.chart-tt').forEach((g) => g.remove());
  });

  describe('KPI y gráficos', () => {
    it('muestra los 4 KPI con la variación contra el período anterior', async () => {
      await crear();
      expect(kpis()).toEqual([
        { etiqueta: 'Cambios de configuración', numero: '8', de: 'en 30 días', pie: '▲ 4 vs. los 30 días anteriores' },
        {
          etiqueta: 'Ejecuciones correctas',
          numero: '4',
          de: 'de 7 ejecuciones',
          pie: '57% correctas · 2 con error · 1 sin ejecutar',
        },
        { etiqueta: 'Analistas que modificaron', numero: '2', de: 'de 4 analistas', pie: 'AR PS' },
        {
          etiqueta: 'Conflictos resueltos',
          numero: '1',
          de: 'conflicto',
          pie: 'Dos analistas editaron el mismo campo',
        },
      ]);
      expect(el.querySelector<HTMLElement>('.kpi-bar span')?.style.width).toBe('57%');
    });

    it('variación negativa, sin variación y período de un día', async () => {
      api.resumen.mockImplementation((desde: string, hasta: string) => {
        const r = resumenDemo(desde, hasta);
        return Promise.resolve({
          ...r,
          kpis: {
            ...r.kpis,
            cambios: { valor: 0, anterior: 3, variacionPct: -100 },
            analistas: { valor: 0, anterior: 0, variacionPct: 0 },
            conflictos: { valor: 3, anterior: 0, variacionPct: null },
          },
          series: { ...r.series, porUsuario: [] },
        });
      });
      await crear();
      expect(kpis()[0]?.pie).toBe('▼ 3 vs. los 30 días anteriores');
      expect(kpis()[2]?.pie).toBe('Nadie modificó la configuración');
      expect(kpis()[3]?.de).toBe('conflictos');
      expect(el.querySelector('.delta.down')).not.toBeNull();
    });

    it('«Sin variación» y «el día anterior» cuando el período es de un día', async () => {
      api.resumen.mockImplementation((desde: string, hasta: string) => {
        const r = resumenDemo(desde, hasta);
        return Promise.resolve({ ...r, kpis: { ...r.kpis, cambios: { valor: 2, anterior: 2, variacionPct: 0 } } });
      });
      await crear();
      boton('Personalizado').click();
      await asentar();
      const [desde, hasta] = Array.from(el.querySelectorAll<HTMLInputElement>('.date-range input'));
      (desde as HTMLInputElement).value = '2026-07-15';
      (hasta as HTMLInputElement).value = '2026-07-15';
      hasta?.dispatchEvent(new Event('change'));
      await asentar();
      expect(kpis()[0]).toMatchObject({ de: 'en 1 día', pie: 'Sin variación vs. el día anterior' });
    });

    it('cambios por día: una columna por día, máximo y eje con primer día, medio y último', async () => {
      await crear();
      expect(el.querySelectorAll('.col')).toHaveLength(30);
      expect(limpio(el.querySelector('.chart-sub'))).toBe('Máximo 5 en un día');
      expect(Array.from(el.querySelectorAll('ui-col-chart .xaxis span')).map((s) => s.textContent)).toEqual([
        '16-06',
        '30-06',
        '15-07',
      ]);
    });

    it('tooltip de las columnas: fecha, fin de semana y cantidad', async () => {
      await crear();
      const columnas = el.querySelectorAll('.col');
      columnas[29]?.dispatchEvent(new MouseEvent('mouseenter')); // miércoles 15-07
      expect(document.querySelector('.chart-tt')?.textContent).toBe('15-07-2026\n5 cambios');
      columnas[26]?.dispatchEvent(new MouseEvent('mouseenter')); // domingo 12-07
      expect(document.querySelector('.chart-tt')?.textContent).toBe('12-07-2026 · fin de semana\n0 cambios');
    });

    it('resultado de las ejecuciones: leyenda con el total por resultado, una celda por día y su tooltip', async () => {
      await crear();
      expect(Array.from(el.querySelectorAll('.legend .lg')).map((l) => limpio(l))).toEqual([
        '✓ Correcta 4',
        '! Con error 2',
        '– No se ejecutó 1',
        'Sin ejecución (fin de semana)',
      ]);
      const celdasStrip = el.querySelectorAll('ui-strip-chart .sq');
      expect(celdasStrip).toHaveLength(30);
      celdasStrip[0]?.dispatchEvent(new MouseEvent('mouseenter'));
      expect(document.querySelector('.chart-tt')?.textContent).toBe(
        '16-06-2026 · Correcta\nNovedades clientes · configuración v140 · duró 40 min',
      );
      celdasStrip[1]?.dispatchEvent(new MouseEvent('mouseenter'));
      expect(document.querySelector('.chart-tt')?.textContent).toBe('17-06-2026\nSin ejecución');
    });

    it('barras por analista (con avatar) y por sección, con tooltip', async () => {
      await crear();
      const [porUsuario, porSeccion] = Array.from(el.querySelectorAll('ui-hbars'));
      expect(Array.from(porUsuario?.querySelectorAll('.hb') ?? []).map((f) => limpio(f))).toEqual([
        'AR Ana Rojas 5',
        'PS Pedro Soto 3',
      ]);
      expect(Array.from(porSeccion?.querySelectorAll('.hb') ?? []).map((f) => limpio(f))).toEqual([
        'Restricciones 6',
        'Novedades 2',
        'Parámetros 0',
      ]);
      porUsuario?.querySelector('.hb')?.dispatchEvent(new MouseEvent('mouseenter'));
      expect(document.querySelector('.chart-tt')?.textContent).toBe('Ana Rojas\n5 cambios');
      porSeccion?.querySelectorAll('.hb')[1]?.dispatchEvent(new MouseEvent('mouseenter'));
      expect(document.querySelector('.chart-tt')?.textContent).toBe('Novedades\n2 cambios');
    });

    it('error del resumen: aviso con «Reintentar», que vuelve a pedirlo', async () => {
      api.resumen.mockRejectedValueOnce(new Error('500'));
      fixture = TestBed.createComponent(Actividad);
      el = fixture.nativeElement as HTMLElement;
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('No se pudo cargar el resumen de actividad.');
      });
      expect(el.querySelector('ui-kpi')).toBeNull();
      const reintentar = Array.from(el.querySelectorAll<HTMLButtonElement>('ui-empty button')).find(
        (b) => limpio(b) === 'Reintentar',
      );
      reintentar?.click();
      await asentar();
      expect(el.querySelectorAll('ui-kpi')).toHaveLength(4);
    });
  });

  describe('período', () => {
    it('empieza en 30 días; elegir 7 o 90 pide el resumen de ese rango', async () => {
      await crear();
      expect(boton('Últimos 30 días').getAttribute('aria-checked')).toBe('true');
      expect(el.querySelector<HTMLElement>('.date-range')?.hidden).toBe(true);
      boton('Últimos 7 días').click();
      await asentar();
      expect(api.resumen).toHaveBeenLastCalledWith('2026-07-09', '2026-07-15');
      expect(boton('Últimos 7 días').getAttribute('aria-checked')).toBe('true');
      expect(el.querySelectorAll('.col')).toHaveLength(7);
      boton('Últimos 90 días').click();
      await asentar();
      expect(api.resumen).toHaveBeenLastCalledWith('2026-04-17', '2026-07-15');
    });

    it('personalizado: muestra desde/hasta con el rango actual (hasta limitado a hoy) y aplica las fechas elegidas', async () => {
      await crear();
      boton('Personalizado').click();
      await asentar();
      const [desde, hasta] = Array.from(el.querySelectorAll<HTMLInputElement>('.date-range input')) as [
        HTMLInputElement,
        HTMLInputElement,
      ];
      expect(el.querySelector<HTMLElement>('.date-range')?.hidden).toBe(false);
      expect([desde.value, hasta.value]).toEqual(['2026-06-16', '2026-07-15']);
      expect(hasta.max).toBe('2026-07-15');
      expect(desde.max).toBe('2026-07-15');

      desde.value = '2026-07-01';
      hasta.value = '2026-07-08';
      desde.dispatchEvent(new Event('change'));
      await asentar();
      expect(api.resumen).toHaveBeenLastCalledWith('2026-07-01', '2026-07-08');
      expect(hasta.min).toBe('2026-07-01');
      expect(kpis()[0]?.de).toBe('en 8 días');
    });

    it('fechas al revés se intercambian y un rango mayor a 366 días se acorta (los campos reflejan lo aplicado)', async () => {
      await crear();
      boton('Personalizado').click();
      await asentar();
      const [desde, hasta] = Array.from(el.querySelectorAll<HTMLInputElement>('.date-range input')) as [
        HTMLInputElement,
        HTMLInputElement,
      ];
      desde.value = '2026-07-10';
      hasta.value = '2026-07-02';
      hasta.dispatchEvent(new Event('change'));
      await asentar();
      expect([desde.value, hasta.value]).toEqual(['2026-07-02', '2026-07-10']);

      desde.value = '2020-01-01';
      hasta.value = '2026-07-15';
      desde.dispatchEvent(new Event('change'));
      await asentar();
      expect([desde.value, hasta.value]).toEqual(['2025-07-15', '2026-07-15']);
      expect(api.resumen).toHaveBeenLastCalledWith('2025-07-15', '2026-07-15');
    });

    it('una fecha incompleta (mientras se escribe) se ignora', async () => {
      await crear();
      boton('Personalizado').click();
      await asentar();
      const llamadas = api.resumen.mock.calls.length;
      const [desde] = Array.from(el.querySelectorAll<HTMLInputElement>('.date-range input'));
      (desde as HTMLInputElement).value = '';
      desde?.dispatchEvent(new Event('change'));
      TestBed.tick();
      expect(api.resumen).toHaveBeenCalledTimes(llamadas);
    });
  });

  describe('listado', () => {
    it('muestra fecha y hora de Chile, usuario, etiqueta, sección y detalle con el comentario', async () => {
      api.listar.mockResolvedValue(
        paginaDemo([
          eventoDemo('c1', { comentario: 'Ajuste pedido por riesgo' }),
          eventoDemo('c2', {
            tipo: 'conflicto',
            en: '2026-07-16T03:30:05.000Z',
            seccion: 'novedades',
            detalle: 'Variable X: conservó su versión sobre la de Pedro Soto',
          }),
          eventoDemo('p1', { tipo: 'proceso', seccion: 'proceso', detalle: 'Proceso detenido (risk-start)' }),
          SESION_DEMO,
          EJECUCION_DEMO,
        ]),
      );
      await crear();
      expect(celdas(filas()[0])).toEqual([
        '15-07-2026',
        '10:30:45',
        'AR Ana Rojas',
        'Cambio de configuración',
        'Restricciones',
        'CAST CMF: Activada “Ajuste pedido por riesgo”',
      ]);
      expect(celdas(filas()[1])).toEqual([
        '15-07-2026',
        '23:30:05',
        'AR Ana Rojas',
        'Conflicto resuelto',
        'Novedades',
        'Variable X: conservó su versión sobre la de Pedro Soto',
      ]);
      expect(celdas(filas()[2])[3]).toBe('Estado del proceso');
      expect(celdas(filas()[3])).toEqual([
        '15-07-2026',
        '08:00:00',
        'AR Ana Rojas',
        'Inicio de sesión',
        '—',
        'Ingreso con cuenta corporativa (Entra ID)',
      ]);
      expect(celdas(filas()[4])).toEqual([
        '14-07-2026',
        '20:10:00',
        '⚙ Sistema',
        'Ejecución · con error',
        '—',
        'Novedades clientes · configuración v140 · Experian no respondió tras 3 intentos',
      ]);
      expect(filas()[0]?.querySelector('ui-tag .tag.type')).not.toBeNull();
      expect(filas()[1]?.querySelector('ui-tag .tag.pend')).not.toBeNull();
      expect(filas()[2]?.querySelector('ui-tag .tag.missing')).not.toBeNull();
      expect(filas()[3]?.querySelector('ui-tag .tag.aplica')).not.toBeNull();
      expect(filas()[4]?.querySelector('ui-tag .tag.nunca')).not.toBeNull();
    });

    it('las ejecuciones correctas y las no ejecutadas llevan su etiqueta', async () => {
      api.listar.mockResolvedValue(
        paginaDemo([
          eventoDemo('x1', { ...EJECUCION_DEMO, id: 'x1', accion: 'ok' }),
          eventoDemo('x2', { ...EJECUCION_DEMO, id: 'x2', accion: 'detenida' }),
        ]),
      );
      await crear();
      expect(celdas(filas()[0])[3]).toBe('Ejecución · correcta');
      expect(filas()[0]?.querySelector('.tag.tono-ok')).not.toBeNull();
      expect(celdas(filas()[1])[3]).toBe('Ejecución · no se ejecutó');
      expect(filas()[1]?.querySelector('.tag.vencida')).not.toBeNull();
    });

    it('el texto de un evento se muestra como texto (no como HTML)', async () => {
      api.listar.mockResolvedValue(paginaDemo([eventoDemo('h', { detalle: '<img src=x onerror=alert(1)>' })]));
      await crear();
      expect(el.querySelector('tbody img')).toBeNull();
      expect(filas()[0]?.querySelectorAll('td')[5]?.textContent?.trim()).toBe('<img src=x onerror=alert(1)>');
    });

    it('pagina de a 15: conteo "Mostrando X–Y de N", pager y petición de la página elegida', async () => {
      const pagina1 = Array.from({ length: 15 }, (_, i) => eventoDemo(`p${i}`));
      api.listar.mockImplementation((c: { pagina: number }) =>
        Promise.resolve(paginaDemo(c.pagina === 1 ? pagina1 : [eventoDemo('z1'), eventoDemo('z2')], 17, c.pagina)),
      );
      await crear();
      expect(filas()).toHaveLength(15);
      expect(conteo()).toBe('Mostrando 1–15 de 17');
      expect(ultimaConsulta()).toMatchObject({ pagina: 1, tamano: 15 });
      expect(el.querySelectorAll('ui-pager .pg')).toHaveLength(2);

      boton('2').click();
      await asentar();
      expect(ultimaConsulta()).toMatchObject({ pagina: 2, tamano: 15 });
      expect(filas()).toHaveLength(2);
      expect(conteo()).toBe('Mostrando 16–17 de 17');
      boton('Anterior').click();
      await asentar();
      expect(ultimaConsulta()).toMatchObject({ pagina: 1 });
    });

    it('con una sola página no hay pager', async () => {
      await crear();
      expect(el.querySelector('ui-pager nav')).toBeNull();
      expect(conteo()).toBe('Mostrando 1–1 de 1');
    });
  });

  describe('filtros', () => {
    it('tipo, usuario y sección se envían a la API y vuelven a la página 1', async () => {
      api.listar.mockResolvedValue(paginaDemo([eventoDemo('a')], 40));
      await crear();
      boton('3').click();
      await asentar();
      await elegir('Tipo', 'Conflicto resuelto');
      expect(ultimaConsulta()).toMatchObject({ tipo: 'conflicto', pagina: 1 });
      await elegir('Usuario', 'Ana Rojas');
      expect(ultimaConsulta()).toMatchObject({ tipo: 'conflicto', usuario: 'Ana Rojas' });
      await elegir('Sección', 'Novedades');
      expect(ultimaConsulta()).toMatchObject({ seccion: 'novedades' });
    });

    it('las listas ofrecen los tipos, los usuarios de demo con «Sistema» y las secciones con «Sistema»', async () => {
      await crear();
      const textos = (s: HTMLSelectElement) => Array.from(s.options).map((o) => o.text);
      expect(textos(selector('Tipo'))).toEqual([
        'Todos los tipos',
        'Cambio de configuración',
        'Ejecución del proceso',
        'Estado del proceso',
        'Conflicto resuelto',
        'Inicio de sesión',
      ]);
      expect(textos(selector('Usuario'))).toEqual([
        'Todos los usuarios',
        'Pedro Soto',
        'Ana Rojas',
        'Luis Pérez',
        'Carla Muñoz',
        'Sistema',
      ]);
      expect(textos(selector('Sección'))).toEqual([
        'Todas las secciones',
        'Restricciones',
        'Novedades',
        'Parámetros',
        'Excepciones',
        'Proceso',
        'Sistema',
      ]);
    });

    it('«Sistema» como sección muestra ejecuciones y sesiones (resuelto en el cliente)', async () => {
      api.listarTodos.mockImplementation((c: { tipo: string }) =>
        Promise.resolve(c.tipo === 'ejecucion' ? [EJECUCION_DEMO] : [SESION_DEMO]),
      );
      await crear();
      await elegir('Sección', 'Sistema');
      expect(filas().map((f) => celdas(f)[3])).toEqual(['Inicio de sesión', 'Ejecución · con error']);
      expect(conteo()).toBe('Mostrando 1–2 de 2');
    });

    it('la búsqueda espera a que se deje de escribir y se envía recortada', async () => {
      await crear();
      api.listar.mockClear();
      vi.useFakeTimers();
      const campo = el.querySelector('.search input') as HTMLInputElement;
      for (const texto of ['c', 'ca', ' cast ']) {
        campo.value = texto;
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await vi.advanceTimersByTimeAsync(ESPERA_BUSQUEDA_MS - 1);
      TestBed.tick();
      expect(api.listar).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      TestBed.tick();
      expect(api.listar).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ q: 'cast', pagina: 1 }));
    });

    it('sin resultados y con filtros: «Mostrando 0 de N» y «Limpiar filtros» que restablece todo', async () => {
      await crear();
      api.listar.mockImplementation((c: { tamano: number; tipo?: string }) =>
        Promise.resolve(
          c.tipo === 'sesion'
            ? paginaDemo([], 0)
            : paginaDemo(c.tamano === 1 ? [eventoDemo('a')] : [eventoDemo('a')], 42),
        ),
      );
      await elegir('Tipo', 'Inicio de sesión');
      expect(limpio(el)).toContain('No hay actividad que coincida con los filtros.');
      expect(conteo()).toBe('Mostrando 0 de 42');
      boton('Limpiar filtros').click();
      await asentar();
      expect(selector('Tipo').value).toBe('0');
      expect(ultimaConsulta()).toMatchObject({ pagina: 1, q: '' });
      expect(ultimaConsulta().tipo).toBeUndefined();
      expect(filas()).toHaveLength(1);
    });

    it('sin resultados y sin filtros: mensaje sin botón de limpiar', async () => {
      api.listar.mockResolvedValue(paginaDemo([], 0));
      await crear();
      expect(limpio(el.querySelector('tbody, .empty'))).toBe('No hay actividad que coincida con los filtros.');
      expect(el.querySelector('ui-empty button')).toBeNull();
      expect(conteo()).toBe('Mostrando 0 de 0');
    });
  });

  describe('error del listado', () => {
    it('muestra el aviso con «Reintentar» y, al reintentar, el listado', async () => {
      api.listar.mockRejectedValueOnce(new Error('500'));
      fixture = TestBed.createComponent(Actividad);
      el = fixture.nativeElement as HTMLElement;
      await vi.waitFor(() => {
        TestBed.tick();
        expect(limpio(el)).toContain('No se pudo cargar el detalle de actividad.');
      });
      expect(filas()).toHaveLength(0);
      expect(conteo()).toBe('');
      Array.from(el.querySelectorAll<HTMLButtonElement>('ui-empty button'))
        .find((b) => limpio(b) === 'Reintentar')
        ?.click();
      await asentar();
      expect(filas()).toHaveLength(1);
    });
  });
});

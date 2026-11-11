import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  RESUMEN_MAX_DIAS,
  diasDelRango,
  hoyISO,
  type Evento,
  type ResumenRespuesta,
  type SeccionActividad,
  type TipoEvento,
} from '@originacion/contracts';
import { Reloj } from '../../shared/reloj/reloj';
import { ActividadApi, type ConsultaActividad } from './actividad.api';
import { sumarDias } from './fechas';

/** Filas por página del listado (`MON_PAGE` del prototipo). */
export const FILAS_POR_PAGINA = 15;
/** Espera tras la última tecla antes de buscar en el servidor. */
export const ESPERA_BUSQUEDA_MS = 300;

export type Periodo = 7 | 30 | 90 | 'custom';
export type FiltroTipo = 'all' | TipoEvento;
/** `sistema` no es una sección de la API (ejecuciones y sesiones llevan `seccion` nula): se resuelve en el cliente. */
export type FiltroSeccion = 'all' | SeccionActividad | 'sistema';

export interface RangoDias {
  desde: string;
  hasta: string;
}

/** Orden del listado: el más reciente primero y, a igual hora, por `id` (como la API). */
function porRecientes(a: Evento, b: Evento): number {
  return Date.parse(b.en) - Date.parse(a.en) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Estado de la pantalla de actividad: período, filtros, página y las dos cargas (resumen y listado). Se provee en el
 * componente (un store por pantalla). Cada cambio de período o filtro vuelve a pedir los datos a la API; una respuesta
 * que llega tarde (porque ya se pidió otra) se descarta.
 */
@Injectable()
export class ActividadStore {
  private readonly api = inject(ActividadApi);
  private readonly reloj = inject(Reloj);

  // --- Período ---
  readonly periodo = signal<Periodo>(30);
  private readonly desdeCustom = signal<string | null>(null);
  private readonly hastaCustom = signal<string | null>(null);

  /** Hoy en America/Santiago. */
  readonly hoy = computed(() => hoyISO(this.reloj.ahora()));

  /** Días del período activo (ambos extremos incluidos). */
  readonly rango = computed<RangoDias>(
    () => {
      const periodo = this.periodo();
      const desde = this.desdeCustom();
      const hasta = this.hastaCustom();
      if (periodo === 'custom' && desde !== null && hasta !== null) {
        return { desde, hasta };
      }
      const dias = periodo === 'custom' ? 30 : periodo;
      return { desde: sumarDias(this.hoy(), -(dias - 1)), hasta: this.hoy() };
    },
    { equal: (a, b) => a.desde === b.desde && a.hasta === b.hasta },
  );

  // --- Filtros del listado ---
  readonly tipo = signal<FiltroTipo>('all');
  readonly usuario = signal('all');
  readonly seccion = signal<FiltroSeccion>('all');
  /** Lo que hay escrito en la búsqueda. */
  readonly busqueda = signal('');
  /** Búsqueda aplicada (con espera): la que se envía a la API. */
  private readonly q = signal('');
  readonly pagina = signal(1);
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  readonly hayFiltros = computed(
    () => this.q() !== '' || this.tipo() !== 'all' || this.usuario() !== 'all' || this.seccion() !== 'all',
  );

  // --- Resumen (KPI y gráficos) ---
  readonly resumen = signal<ResumenRespuesta | null>(null);
  readonly resumenCargando = signal(true);
  readonly resumenError = signal(false);

  // --- Listado ---
  readonly eventos = signal<readonly Evento[]>([]);
  readonly total = signal(0);
  /** Eventos del período sin filtros: solo se pide cuando los filtros dejan el listado vacío ("Mostrando 0 de N"). */
  readonly totalPeriodo = signal(0);
  readonly listaCargando = signal(true);
  readonly listaError = signal(false);

  readonly paginas = computed(() => Math.max(1, Math.ceil(this.total() / FILAS_POR_PAGINA)));
  /** Índice (desde 0) de la primera fila de la página. */
  readonly desdeFila = computed(() => (this.pagina() - 1) * FILAS_POR_PAGINA);

  private readonly consulta = computed<ListadoConsulta>(() => ({
    ...this.rango(),
    tipo: this.tipo(),
    usuario: this.usuario(),
    seccion: this.seccion(),
    q: this.q(),
    pagina: this.pagina(),
  }));

  private seqResumen = 0;
  private seqLista = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.limpiarTemporizador());
    effect(() => {
      const { desde, hasta } = this.rango();
      untracked(() => void this.cargarResumen(desde, hasta));
    });
    effect(() => {
      const c = this.consulta();
      untracked(() => void this.cargarLista(c));
    });
  }

  // --- Acciones: período ---

  seleccionarPeriodo(periodo: Periodo): void {
    if (periodo === 'custom') {
      if (this.desdeCustom() === null || this.hastaCustom() === null) {
        const { desde, hasta } = this.rango();
        this.desdeCustom.set(desde);
        this.hastaCustom.set(hasta);
      }
    } else {
      this.desdeCustom.set(null);
      this.hastaCustom.set(null);
    }
    this.periodo.set(periodo);
    this.pagina.set(1);
  }

  /**
   * Fija un período personalizado. Si `desde` es posterior a `hasta` los intercambia; `hasta` no pasa de hoy y el
   * período no supera el máximo de la API (366 días: se acorta por el inicio).
   */
  fijarFechas(desde: string, hasta: string): void {
    let [d, h] = desde <= hasta ? [desde, hasta] : [hasta, desde];
    if (h > this.hoy()) {
      h = this.hoy();
    }
    if (d > h) {
      d = h;
    }
    if (diasDelRango(d, h) > RESUMEN_MAX_DIAS) {
      d = sumarDias(h, -(RESUMEN_MAX_DIAS - 1));
    }
    this.desdeCustom.set(d);
    this.hastaCustom.set(h);
    this.periodo.set('custom');
    this.pagina.set(1);
  }

  // --- Acciones: filtros y página ---

  cambiarTipo(valor: FiltroTipo): void {
    this.tipo.set(valor);
    this.pagina.set(1);
  }

  cambiarUsuario(valor: string): void {
    this.usuario.set(valor);
    this.pagina.set(1);
  }

  cambiarSeccion(valor: FiltroSeccion): void {
    this.seccion.set(valor);
    this.pagina.set(1);
  }

  /** Registra lo escrito y, pasada la espera, aplica la búsqueda y vuelve a la página 1. */
  buscar(texto: string): void {
    this.busqueda.set(texto);
    this.limpiarTemporizador();
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      this.q.set(texto.trim());
      this.pagina.set(1);
    }, ESPERA_BUSQUEDA_MS);
  }

  limpiarFiltros(): void {
    this.limpiarTemporizador();
    this.busqueda.set('');
    this.q.set('');
    this.tipo.set('all');
    this.usuario.set('all');
    this.seccion.set('all');
    this.pagina.set(1);
  }

  irA(pagina: number): void {
    this.pagina.set(Math.min(Math.max(1, pagina), this.paginas()));
  }

  // --- Reintentos ---

  reintentarResumen(): void {
    const { desde, hasta } = this.rango();
    void this.cargarResumen(desde, hasta);
  }

  reintentarLista(): void {
    void this.cargarLista(this.consulta());
  }

  // --- Carga ---

  private async cargarResumen(desde: string, hasta: string): Promise<void> {
    const n = ++this.seqResumen;
    this.resumenCargando.set(true);
    this.resumenError.set(false);
    try {
      const resumen = await this.api.resumen(desde, hasta);
      if (n === this.seqResumen) {
        this.resumen.set(resumen);
        this.resumenCargando.set(false);
      }
    } catch {
      if (n === this.seqResumen) {
        this.resumenError.set(true);
        this.resumenCargando.set(false);
      }
    }
  }

  private async cargarLista(c: ListadoConsulta): Promise<void> {
    const n = ++this.seqLista;
    this.listaCargando.set(true);
    this.listaError.set(false);
    try {
      const { items, total } = await this.consultar(c);
      if (n !== this.seqLista) {
        return;
      }
      const paginas = Math.max(1, Math.ceil(total / FILAS_POR_PAGINA));
      if (items.length === 0 && total > 0 && c.pagina > paginas) {
        // Quedó menos de lo esperado (otra página desapareció): vuelve a pedir la última.
        this.pagina.set(paginas);
        return;
      }
      let totalPeriodo = total;
      if (total === 0 && hayFiltro(c)) {
        totalPeriodo = (await this.api.listar({ desde: c.desde, hasta: c.hasta, pagina: 1, tamano: 1 })).total;
        if (n !== this.seqLista) {
          return;
        }
      }
      this.eventos.set(items);
      this.total.set(total);
      this.totalPeriodo.set(totalPeriodo);
      this.listaCargando.set(false);
    } catch {
      if (n === this.seqLista) {
        this.listaError.set(true);
        this.listaCargando.set(false);
      }
    }
  }

  /** Pide la página a la API; la sección `sistema` (sin equivalente en la API) se arma en el cliente. */
  private async consultar(c: ListadoConsulta): Promise<{ items: Evento[]; total: number }> {
    const base: ConsultaActividad = { desde: c.desde, hasta: c.hasta, q: c.q };
    if (c.usuario !== 'all') {
      base.usuario = c.usuario;
    }
    if (c.seccion !== 'sistema') {
      return this.api.listar({
        ...base,
        ...(c.tipo !== 'all' && { tipo: c.tipo }),
        ...(c.seccion !== 'all' && { seccion: c.seccion }),
        pagina: c.pagina,
        tamano: FILAS_POR_PAGINA,
      });
    }
    // «Sistema» = lo que no tiene sección: ejecuciones y sesiones.
    const tipos = (['ejecucion', 'sesion'] as const).filter((t) => c.tipo === 'all' || c.tipo === t);
    if (tipos.length === 0) {
      return { items: [], total: 0 };
    }
    const [unico] = tipos;
    if (tipos.length === 1 && unico) {
      return this.api.listar({ ...base, tipo: unico, pagina: c.pagina, tamano: FILAS_POR_PAGINA });
    }
    const todos = (await Promise.all(tipos.map((tipo) => this.api.listarTodos({ ...base, tipo })))).flat();
    todos.sort(porRecientes);
    const desde = (c.pagina - 1) * FILAS_POR_PAGINA;
    return { items: todos.slice(desde, desde + FILAS_POR_PAGINA), total: todos.length };
  }

  private limpiarTemporizador(): void {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }
}

interface ListadoConsulta extends RangoDias {
  tipo: FiltroTipo;
  usuario: string;
  seccion: FiltroSeccion;
  q: string;
  pagina: number;
}

function hayFiltro(c: ListadoConsulta): boolean {
  return c.q !== '' || c.tipo !== 'all' || c.usuario !== 'all' || c.seccion !== 'all';
}

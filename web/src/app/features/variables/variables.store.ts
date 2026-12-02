import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { ColumnaMetadataCatalogo, VariablesQuery, VariablesRespuesta } from '@originacion/contracts';
import { VariablesApi } from './variables.api';

/** Espera tras la última tecla antes de buscar en el servidor. */
export const ESPERA_BUSQUEDA_MS = 300;

export type FiltroTabla = 'all' | (string & {});
export type FiltroUso = 'all' | NonNullable<VariablesQuery['uso']>;

/**
 * Estado de la pantalla del catálogo (solo lectura): buscador, filtros por tablón y uso, y lista. Se provee en el componente
 * (un store por pantalla). Cada cambio de filtro o búsqueda vuelve a pedir la lista a la API; una respuesta que llega
 * tarde se descarta.
 */
@Injectable()
export class VariablesStore {
  private readonly api = inject(VariablesApi);

  // --- Filtros ---
  readonly tabla = signal<FiltroTabla>('all');
  readonly uso = signal<FiltroUso>('all');
  /** Lo que hay escrito en la búsqueda. */
  readonly busqueda = signal('');
  /** Búsqueda aplicada (con espera): la que se envía a la API. */
  private readonly q = signal('');
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  readonly hayFiltros = computed(() => this.q() !== '' || this.tabla() !== 'all' || this.uso() !== 'all');

  // --- Lista ---
  readonly items = signal<readonly ColumnaMetadataCatalogo[]>([]);
  /** Conteo por tablón de toda la metadata (sin filtros). */
  readonly tablas = signal<VariablesRespuesta['tablas']>([]);
  readonly cargando = signal(true);
  readonly error = signal(false);

  /** Columnas de toda la metadata (suma de los tablones). */
  readonly totalGeneral = computed(() => this.tablas().reduce((suma, t) => suma + t.total, 0));

  private readonly consulta = computed<VariablesQuery>(() => {
    const uso = this.uso();
    return {
      ...(this.tabla() !== 'all' && { tabla: this.tabla() }),
      ...(uso !== 'all' && { uso }),
      ...(this.q() !== '' && { q: this.q() }),
    };
  });

  private seq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.limpiarTemporizador());
    effect(() => {
      const c = this.consulta();
      untracked(() => void this.cargar(c));
    });
  }

  cambiarTabla(valor: FiltroTabla): void {
    this.tabla.set(valor);
  }

  cambiarUso(valor: FiltroUso): void {
    this.uso.set(valor);
  }

  /** Registra lo escrito y, pasada la espera, aplica la búsqueda. */
  buscar(texto: string): void {
    this.busqueda.set(texto);
    this.limpiarTemporizador();
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      this.q.set(texto.trim());
    }, ESPERA_BUSQUEDA_MS);
  }

  limpiarFiltros(): void {
    this.limpiarTemporizador();
    this.busqueda.set('');
    this.q.set('');
    this.tabla.set('all');
    this.uso.set('all');
  }

  reintentar(): void {
    void this.cargar(this.consulta());
  }

  private async cargar(c: VariablesQuery): Promise<void> {
    const n = ++this.seq;
    this.cargando.set(true);
    this.error.set(false);
    try {
      const { items, tablas } = await this.api.listar(c);
      if (n === this.seq) {
        this.items.set(items);
        this.tablas.set(tablas);
        this.cargando.set(false);
      }
    } catch {
      if (n === this.seq) {
        this.error.set(true);
        this.cargando.set(false);
      }
    }
  }

  private limpiarTemporizador(): void {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }
}

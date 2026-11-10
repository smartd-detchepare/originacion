import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { idUnico } from '../id-unico';
import { OpcionSegmentada, UiSegmented } from '../segmented/ui-segmented';

export type EstadoFiltro = 'all' | 'on' | 'off';

export interface CategoriaFiltro {
  clave: string;
  etiqueta: string;
  /** Texto secundario bajo la etiqueta (por ejemplo, la descripción del diccionario). */
  sub?: string;
  activas: number;
  total: number;
}

/**
 * Barra de filtros (`renderFilterBar` del prototipo): búsqueda, categorías con multiselección, estado,
 * filtros aplicados y conteo de resultados. `seleccion` en `null` significa "todas las categorías".
 */
@Component({
  selector: 'ui-filtro',
  imports: [UiSegmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-filtro.html',
  styleUrl: './ui-filtro.scss',
  host: {
    '(document:click)': 'clicFuera($event)',
    '(document:keydown.escape)': 'cerrar()',
  },
})
export class UiFiltro {
  private readonly injector = inject(Injector);

  readonly busqueda = model('');
  readonly seleccion = model<readonly string[] | null>(null);
  readonly estado = model<EstadoFiltro>('all');

  readonly categorias = input.required<readonly CategoriaFiltro[]>();
  /** Total de ítems por estado, para los contadores del control segmentado. */
  readonly conteoActivas = input(0);
  readonly conteoInactivas = input(0);
  /** Resultados visibles y total, para "Mostrando X de Y". */
  readonly mostrando = input(0);
  readonly total = input(0);
  readonly etiquetaBusqueda = input('Buscar por nombre o variable (ej. CAST_CMF)');
  readonly placeholder = input('Nombre o variable');

  protected readonly popId = idUnico('fsel-pop');
  protected readonly abierto = signal(false);
  protected readonly busquedaCategoria = signal('');
  private readonly selector = viewChild<ElementRef<HTMLElement>>('selector');
  private readonly campoCategoria = viewChild<ElementRef<HTMLInputElement>>('campoCategoria');

  protected readonly seleccionadas = computed(() => this.seleccion() ?? this.categorias().map((c) => c.clave));
  protected readonly filtraCategorias = computed(
    () => this.seleccion() !== null && this.seleccionadas().length < this.categorias().length,
  );
  protected readonly conBuscadorCategorias = computed(() => this.categorias().length > 6);
  protected readonly visibles = computed(() => {
    const q = this.busquedaCategoria().trim().toLowerCase();
    return this.categorias().filter((c) => !q || `${c.etiqueta} ${c.sub ?? ''}`.toLowerCase().includes(q));
  });
  protected readonly opcionesEstado = computed<readonly OpcionSegmentada[]>(() => [
    { valor: 'all', etiqueta: 'Todas', contador: this.conteoActivas() + this.conteoInactivas() },
    { valor: 'on', etiqueta: 'Activas', contador: this.conteoActivas() },
    { valor: 'off', etiqueta: 'Inactivas', contador: this.conteoInactivas() },
  ]);
  protected readonly chips = computed(() => {
    const chips: { clave: string; texto: string; etiquetaQuitar: string; tipo: 'cat' | 'estado' | 'busqueda' }[] = [];
    if (this.filtraCategorias()) {
      const sel = this.seleccionadas();
      if (sel.length <= 3) {
        for (const clave of sel) {
          const texto = this.categorias().find((c) => c.clave === clave)?.etiqueta ?? clave;
          chips.push({ clave, texto, etiquetaQuitar: `Quitar ${texto}`, tipo: 'cat' });
        }
      } else {
        chips.push({
          clave: '*',
          texto: `${sel.length} categorías`,
          etiquetaQuitar: 'Quitar filtro de categoría',
          tipo: 'cat',
        });
      }
    }
    if (this.estado() !== 'all') {
      chips.push({
        clave: 'estado',
        texto: this.estado() === 'on' ? 'Solo activas' : 'Solo inactivas',
        etiquetaQuitar: 'Quitar filtro de estado',
        tipo: 'estado',
      });
    }
    const q = this.busqueda().trim();
    if (q) {
      chips.push({ clave: 'busqueda', texto: `“${q}”`, etiquetaQuitar: 'Quitar búsqueda', tipo: 'busqueda' });
    }
    return chips;
  });

  protected alternarPopover(): void {
    if (this.abierto()) {
      this.cerrar();
      return;
    }
    this.abierto.set(true);
    afterNextRender(() => this.campoCategoria()?.nativeElement.focus(), { injector: this.injector });
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }

  protected clicFuera(evento: Event): void {
    // composedPath: el clic puede venir de una opción que ya se volvió a dibujar
    const selector = this.selector()?.nativeElement;
    if (this.abierto() && selector && !evento.composedPath().includes(selector)) {
      this.cerrar();
    }
  }

  protected estaSeleccionada(clave: string): boolean {
    return this.seleccionadas().includes(clave);
  }

  protected alternarCategoria(clave: string, evento: Event): void {
    const marcada = (evento.target as HTMLInputElement).checked;
    const sel = new Set(this.seleccionadas());
    if (marcada) {
      sel.add(clave);
    } else {
      sel.delete(clave);
    }
    // conserva el orden de las categorías
    this.seleccion.set(
      this.categorias()
        .map((c) => c.clave)
        .filter((k) => sel.has(k)),
    );
  }

  protected soloEsta(evento: Event, clave: string): void {
    evento.preventDefault();
    this.seleccion.set([clave]);
  }

  protected todas(): void {
    this.seleccion.set(null);
  }

  protected ninguna(): void {
    this.seleccion.set([]);
  }

  protected escribirBusqueda(evento: Event): void {
    this.busqueda.set((evento.target as HTMLInputElement).value);
  }

  protected escribirBusquedaCategoria(evento: Event): void {
    this.busquedaCategoria.set((evento.target as HTMLInputElement).value);
  }

  protected quitar(chip: { clave: string; tipo: 'cat' | 'estado' | 'busqueda' }): void {
    if (chip.tipo === 'estado') {
      this.estado.set('all');
    } else if (chip.tipo === 'busqueda') {
      this.busqueda.set('');
    } else {
      const restantes = chip.clave === '*' ? [] : this.seleccionadas().filter((c) => c !== chip.clave);
      this.seleccion.set(restantes.length ? restantes : null);
    }
  }

  protected limpiar(): void {
    this.seleccion.set(null);
    this.estado.set('all');
    this.busqueda.set('');
  }

  protected cambiarEstado(valor: string): void {
    this.estado.set(valor as EstadoFiltro);
  }
}

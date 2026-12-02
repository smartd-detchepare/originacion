import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { UiEmpty } from '../../shared/ui/empty/ui-empty';
import { UiSelect, type OpcionSelect } from '../../shared/ui/select/ui-select';
import { UiTag } from '../../shared/ui/tag/ui-tag';
import { fechaEvento } from '../actividad/fechas';
import { LimitesBarras } from './limites-barras/limites-barras';
import { VariablesStore, type FiltroTabla, type FiltroUso } from './variables.store';

/** Pestañas de la pantalla, en el orden en que se muestran. */
const PESTANAS = [
  { id: 'variables', etiqueta: 'Variables' },
  { id: 'limites', etiqueta: 'Límites de barras' },
] as const;
type Pestana = (typeof PESTANAS)[number]['id'];

/** Opciones del filtro «Uso». */
const OPCIONES_USO: readonly OpcionSelect<FiltroUso>[] = [
  { valor: 'all', etiqueta: 'Todos los usos' },
  { valor: 'con', etiqueta: 'Con uso' },
  { valor: 'sin', etiqueta: 'Sin uso' },
  { valor: 'restriccion', etiqueta: 'En restricción' },
  { valor: 'novedad', etiqueta: 'En novedad' },
];

/**
 * Pantalla del catálogo de variables (solo Admin): las columnas de la metadata de los tablones, en solo lectura, con
 * buscador y filtros por tablón y uso; más la pestaña «Límites de barras». Es independiente de los filtros de la
 * configuración. Los textos se muestran como texto: Angular los escapa.
 */
@Component({
  selector: 'app-variables',
  imports: [LimitesBarras, UiEmpty, UiSelect, UiTag],
  providers: [VariablesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './variables.html',
  host: { class: 'block' },
})
export class Variables {
  protected readonly store = inject(VariablesStore);

  protected readonly pestanas = PESTANAS;
  protected readonly pestana = signal<Pestana>('variables');

  protected readonly opcionesUso = OPCIONES_USO;

  protected readonly opcionesTabla = computed<readonly OpcionSelect<FiltroTabla>[]>(() => [
    { valor: 'all', etiqueta: 'Todos los tablones' },
    ...this.store.tablas().map((t) => ({ valor: t.tabla, etiqueta: `${t.tabla} (${t.total})` })),
  ]);

  protected readonly textoConteo = computed(() => {
    if (this.store.error() || (this.store.cargando() && this.store.items().length === 0)) {
      return '';
    }
    const n = this.store.items().length;
    const total = this.store.totalGeneral();
    const unidad = (x: number) => (x === 1 ? '1 columna' : `${x} columnas`);
    return this.store.hayFiltros() ? `${n} de ${unidad(total)}` : unidad(n);
  });

  /** Fecha `DD-MM-AAAA` en America/Santiago, o «—» si no hay. */
  protected fecha(marca: string | null): string {
    return marca ? fechaEvento(Date.parse(marca)) : '—';
  }

  /** Flechas, Inicio y Fin (patrón tabs): activan la pestaña vecina y le pasan el foco. */
  protected tecla(evento: KeyboardEvent): void {
    const n = PESTANAS.length;
    const actual = PESTANAS.findIndex((p) => p.id === this.pestana());
    const destino =
      evento.key === 'ArrowRight'
        ? (actual + 1) % n
        : evento.key === 'ArrowLeft'
          ? (actual - 1 + n) % n
          : evento.key === 'Home'
            ? 0
            : evento.key === 'End'
              ? n - 1
              : -1;
    if (destino < 0) return;
    evento.preventDefault();
    this.pestana.set(PESTANAS[destino]?.id ?? 'variables');
    const tabs = (evento.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs?.[destino]?.focus();
  }

  protected buscar(evento: Event): void {
    this.store.buscar((evento.target as HTMLInputElement).value);
  }
}

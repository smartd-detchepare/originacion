import type { DataItem, ItemConfig } from '@originacion/contracts';
import type { EstadoFiltro } from '../../shared/ui/filtro/ui-filtro';

/** Estado de la barra de filtros. `categorias` en `null` = todas. */
export interface FiltrosLista {
  readonly busqueda: string;
  readonly categorias: readonly string[] | null;
  readonly estado: EstadoFiltro;
}

export const SIN_FILTROS: FiltrosLista = { busqueda: '', categorias: null, estado: 'all' };

/** Activa = tiene `on` verdadero (los ítems sin switch no cuentan como activos). */
export const estaActiva = (data: DataItem): boolean => 'on' in data && data.on;

/**
 * `matches` del prototipo: la categoría está elegida, el estado coincide y el texto aparece en el nombre, en algún
 * código de base de datos o en el detalle. Los tres filtros se combinan (todos deben cumplirse).
 */
export function coincide(item: ItemConfig, data: DataItem, filtros: FiltrosLista, todas: readonly string[]): boolean {
  const categorias = filtros.categorias ?? todas;
  if (!item.grupo || !categorias.includes(item.grupo)) {
    return false;
  }
  if (filtros.estado !== 'all' && (filtros.estado === 'on') !== estaActiva(data)) {
    return false;
  }
  const q = filtros.busqueda.trim().toLowerCase();
  if (!q) {
    return true;
  }
  return (
    item.nombre.toLowerCase().includes(q) ||
    item.codigos.some((c) => c.toLowerCase().includes(q)) ||
    (item.definicion.detalle ?? '').toLowerCase().includes(q)
  );
}

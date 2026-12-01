import { chipText, type DataItem, type ItemConfig } from '@originacion/contracts';
import { estaActiva } from './filtros';

/** Reglas que entran en el resumen: activas y sin `noChip` (la vigencia de renta no es una condición de exclusión). */
export function reglasActivas(
  restricciones: readonly ItemConfig[],
  borrador: Readonly<Record<string, DataItem>>,
): readonly ItemConfig[] {
  return restricciones.filter((i) => estaActiva(borrador[i.id] ?? i.data) && i.definicion['noChip'] !== true);
}

/** Texto de la condición de exclusión de una regla con su valor en el borrador. */
export function textoCondicion(item: ItemConfig, data: DataItem): string {
  return chipText({ tipo: item.tipo, nombre: item.nombre, definicion: item.definicion, data, codigos: item.codigos });
}

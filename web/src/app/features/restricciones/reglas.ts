import { chipText, type DataItem, type ItemConfig } from '@originacion/contracts';
import { estaActiva } from './filtros';

/** Reglas que entran en el resumen: las activas (una por restricción, sea de barra, ventana o solo switch). */
export function reglasActivas(
  restricciones: readonly ItemConfig[],
  borrador: Readonly<Record<string, DataItem>>,
): readonly ItemConfig[] {
  return restricciones.filter((i) => estaActiva(borrador[i.id] ?? i.data));
}

/** Texto de la condición de exclusión de una regla con su valor en el borrador. */
export function textoCondicion(item: ItemConfig, data: DataItem): string {
  return chipText({ tipo: item.tipo, nombre: item.nombre, definicion: item.definicion, data, codigos: item.codigos });
}

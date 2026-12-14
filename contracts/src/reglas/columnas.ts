/**
 * Columnas del tablón que revisa una restricción de tipo ventana o de solo switch con columnas elegibles. Función pura, única fuente para la web, la API y la
 * traducción al proceso.
 */

/** Mes final del tramo que cubre una columna: CAST_INT_2_6 → 6, CAST_INT_1 → 1, CMF_DEU_DIR_VEN → null. */
export function mesHasta(codigo: string): number | null {
  const doble = /_(\d+)_(\d+)$/.exec(codigo);
  if (doble) return Number(doble[2]);
  const simple = /_(\d+)$/.exec(codigo);
  return simple ? Number(simple[1]) : null;
}

/** Lo mínimo de una ventana (o de un switch con columnas elegibles) que se necesita para saber qué columnas revisa. */
export interface VentanaColumnas {
  codigos: readonly string[];
  definicion: { buckets?: readonly number[] };
  data: { meses?: number; columnas?: readonly string[] };
}

/**
 * Columnas activas, en el orden de `codigos`. Con `data.columnas` son las de `codigos` que figuran ahí; sin ellas, las
 * que cubre la ventana actual (corte semanal o solo switch, sin `buckets`: todas).
 */
export function columnasActivas(item: VentanaColumnas): string[] {
  const { codigos, definicion, data } = item;
  if (data.columnas) {
    const elegidas = new Set(data.columnas);
    return codigos.filter((c) => elegidas.has(c));
  }
  if (!definicion.buckets || definicion.buckets.length === 0) return [...codigos];
  const meses = data.meses ?? 0;
  return codigos.filter((c) => (mesHasta(c) ?? 0) <= meses);
}

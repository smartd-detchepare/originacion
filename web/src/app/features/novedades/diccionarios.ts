/** Diccionarios del tablón y su orden en pantalla (`DICS` del prototipo). La categoría de una novedad es su `grupo`. */
export const DICCIONARIOS: readonly { readonly clave: string; readonly descripcion: string }[] = [
  { clave: 'BANCO', descripcion: 'Deuda en el banco' },
  { clave: 'CMF', descripcion: 'Deuda en el sistema financiero' },
  { clave: 'ESTRATEGIA', descripcion: 'Variables de filtros y modelos' },
  { clave: 'COMERCIAL', descripcion: 'Datos comerciales' },
  { clave: 'RENTA', descripcion: 'Diccionario de renta' },
  { clave: 'ADICIONAL', descripcion: 'Diccionario adicional' },
];

export const descripcionDiccionario = (clave: string | null): string =>
  DICCIONARIOS.find((d) => d.clave === clave)?.descripcion ?? '';

export interface GrupoDiccionario<T> {
  readonly clave: string;
  readonly descripcion: string;
  readonly items: readonly T[];
}

/** Agrupa por diccionario en el orden de `DICCIONARIOS`, omitiendo los que quedan sin ítems. */
export function agruparPorDiccionario<T extends { readonly grupo: string | null }>(
  items: readonly T[],
): readonly GrupoDiccionario<T>[] {
  return DICCIONARIOS.flatMap(({ clave, descripcion }) => {
    const delGrupo = items.filter((i) => i.grupo === clave);
    return delGrupo.length ? [{ clave, descripcion, items: delGrupo }] : [];
  });
}

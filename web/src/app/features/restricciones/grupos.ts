/** Grupos de restricciones y su orden en pantalla (`R_GROUPS` del prototipo). */
export const GRUPOS_RESTRICCION: readonly { readonly clave: string; readonly etiqueta: string }[] = [
  { clave: 'renta', etiqueta: 'Renta' },
  { clave: 'cmf', etiqueta: 'Comportamiento CMF (sistema financiero)' },
  { clave: 'semanal', etiqueta: 'CMF semanal' },
  { clave: 'interno', etiqueta: 'Comportamiento interno BICE' },
  { clave: 'politicas', etiqueta: 'Políticas y bloqueos' },
  { clave: 'perfil', etiqueta: 'Perfil' },
];

const ENTIDADES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapa un valor de usuario (comentario, nombre) antes de armar el texto HTML que se pasa a `ModalService`
 * (`texto` e `items` admiten marcas como `<b>`): así el valor se ve como texto y no se interpreta como HTML.
 */
export function escaparHtml(valor: string): string {
  return valor.replace(/[&<>"']/g, (c) => ENTIDADES[c] ?? c);
}

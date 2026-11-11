// Apoyo para las pruebas (no se usa en la aplicación).

/** Texto visible de un elemento, con un espacio entre elementos vecinos y espacios colapsados (como `innerText`). */
export function textoVisible(el: Element | null | undefined): string {
  return (el?.innerHTML ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

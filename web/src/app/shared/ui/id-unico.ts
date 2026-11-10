let contador = 0;

/** Genera un id único para enlazar `aria-describedby`, `aria-controls` y similares. */
export function idUnico(prefijo: string): string {
  contador += 1;
  return `${prefijo}-${contador}`;
}

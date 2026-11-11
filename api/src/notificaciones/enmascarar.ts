/**
 * Enmascarado de RUT para la tarjeta y los logs: `12.345.678-5` → `12.***.***-5`.
 * Se deja visible solo el dígito verificador y los dígitos que preceden a los últimos seis del cuerpo.
 */

/** Enmascara un RUT en cualquier forma (`12.345.678-5`, `12345678-5`, `123456785`, con espacios). */
export function enmascararRut(rut: string): string {
  const limpio = rut.replace(/[^0-9kK]/g, '').toUpperCase();
  if (limpio.length < 2) return '***.***-*';
  const dv = limpio.slice(-1);
  const cuerpo = limpio.slice(0, -1);
  const visibles = cuerpo.slice(0, Math.max(0, cuerpo.length - 6));
  return `${visibles === '' ? '' : visibles + '.'}***.***-${dv}`;
}

/**
 * Patrón de RUT dentro de texto libre. Solo se exige que no haya DÍGITOS pegados a los lados (`RUT12.345.678-5` y
 * `12.345.678-5x` se enmascaran). Cuerpo de 7 u 8 dígitos, con o sin puntos o espacios entre grupos, y dos formas:
 * - con guion (con o sin espacios alrededor): siempre es RUT, no hay monto con guion;
 * - sin guion, con el dígito verificador pegado o separado por un espacio (`12 345 678 5`): no se enmascara si el
 *   número va precedido de `$` (monto) ni si el verificador es una `K` pegada a otras letras (`12.345.678 Kilos`).
 * Un número de más de 9 dígitos (ids, montos grandes) no coincide porque no puede tener dígitos a los lados.
 * Es deliberadamente amplio: ante la duda se enmascara.
 */
const CUERPO = String.raw`\d{1,2}(?:[. ]?\d{3}){2}`;
const PATRON_RUT = new RegExp(
  String.raw`(?<!\d)${CUERPO}\s*[-\u2010-\u2015]\s*[\dkK](?!\d)|(?<![\d$])${CUERPO} ?(?:\d(?!\d)|[kK](?!\p{L}))`,
  'gu',
);

/** Reemplaza todo RUT que aparezca en un texto libre por su forma enmascarada. */
export function enmascararRutsEnTexto(texto: string): string {
  return texto.replace(PATRON_RUT, (rut) => enmascararRut(rut));
}

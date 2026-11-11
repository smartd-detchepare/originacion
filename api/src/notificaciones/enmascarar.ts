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
 * Patrón de RUT dentro de texto libre: cuerpo de 7 u 8 dígitos (con o sin puntos o espacios entre grupos), guion
 * opcional (con espacios solo si hay guion) y dígito verificador. Sin letras ni dígitos pegados a los lados.
 * Es deliberadamente amplio: ante la duda se enmascara (un número de 8 o 9 dígitos también queda oculto).
 */
const PATRON_RUT = /(?<![\p{L}\p{N}])\d{1,2}(?:[. ]?\d{3}){2}(?:\s*[-‐-―]\s*)?[\dkK](?![\p{L}\p{N}])/gu;

/** Reemplaza todo RUT que aparezca en un texto libre por su forma enmascarada. */
export function enmascararRutsEnTexto(texto: string): string {
  return texto.replace(PATRON_RUT, (rut) => enmascararRut(rut));
}

import { RutSchema } from '../esquemas/excepciones.js';

/**
 * RUT chileno: normaliza a `12345678-K` (sin puntos ni espacios, guion, DV en mayúscula)
 * y valida el dígito verificador (módulo 11). Devuelve `null` si no es válido.
 */
export function normRut(s: string): string | null {
  const m = String(s)
    .replace(/[.\s]/g, '')
    .replace(/[‐–—]/g, '-')
    .toUpperCase()
    .match(/^(\d{1,8})-?([\dK])$/);
  if (!m) return null;
  const body = (m[1] ?? '').replace(/^0+/, '');
  if (!body) return null;
  let sum = 0;
  let mul = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const r = 11 - (sum % 11);
  const dv = r === 11 ? '0' : r === 10 ? 'K' : String(r);
  return dv === m[2] ? `${body}-${dv}` : null;
}

/** RUT normalizado → `12.345.678-5` (miles con punto, es-CL). */
export const fmtRut = (r: string): string => {
  const [b = '', dv = ''] = r.split('-');
  return new Intl.NumberFormat('es-CL').format(Number(b)) + '-' + dv;
};

/** RUT normalizado (forma de `RutSchema`) cuyo dígito verificador además es correcto. */
export const RutValidoSchema = RutSchema.refine((r) => normRut(r) === r, 'RUT inválido');

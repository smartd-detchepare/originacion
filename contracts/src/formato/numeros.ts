/** Relleno con cero a la izquierda a 2 dígitos. */
export const pad = (n: number): string => String(n).padStart(2, '0');

const nf = new Intl.NumberFormat('es-CL');

/** Número con separador de miles de es-CL: `1234567` → `1.234.567`. */
export const numeroCl = (v: number): string => nf.format(v);

/** Pesos chilenos: `1500000` → `$1.500.000`. */
export const clp = (v: number): string => '$' + nf.format(v);

/** Formato de valor de un control (`fmt` de la definición). */
export interface DefinicionFormato {
  fmt?: string;
  unit?: string;
}

/** Valor de un control según su `fmt`: `clp`, `pct`, `hour` o número con unidad. */
export function fmtVal(def: DefinicionFormato, v: number): string {
  if (def.fmt === 'clp') return clp(v);
  if (def.fmt === 'pct') return v + '%';
  if (def.fmt === 'hour') return pad(v) + ':00';
  return nf.format(v) + (def.unit ? ' ' + def.unit : '');
}

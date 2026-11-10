/**
 * Forma canónica de un valor JSON para compararlo: las claves de los objetos van ordenadas (el orden en que llegan no
 * importa), los arreglos conservan su orden (`[desde, hasta]` no es lo mismo que `[hasta, desde]`) y los campos
 * `undefined` se omiten (como en JSON), así `{on, meses}` y `{on, meses, monto: undefined}` son iguales.
 */
export function canon(valor: unknown): string {
  if (Array.isArray(valor)) {
    return `[${valor.map((v) => canon(v === undefined ? null : v)).join(',')}]`;
  }
  if (valor !== null && typeof valor === 'object') {
    const campos = Object.entries(valor as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([clave, v]) => `${JSON.stringify(clave)}:${canon(v)}`);
    return `{${campos.join(',')}}`;
  }
  return JSON.stringify(valor) ?? 'null';
}

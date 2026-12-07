export * from './propuesta.js';
export * from './sin-condiciones.js';
// De `where.ts` solo se exporta lo que usan otros paquetes; `literal`, `condicionSql`, `TABLA_BASE` y `ES_CLIENTE` son internos.
export type {
  EntradaWhere,
  FilaControl,
  FilaExcepcion,
  FilaNovedad,
  FilaReglaVigente,
  ResultadoWhere,
} from './where.js';
export { generarWhere } from './where.js';

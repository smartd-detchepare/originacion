import type { ItemConfig } from '@originacion/contracts';

/** Fila de `filtro` o `parametro_proceso` con lo que hace falta para armar un `ItemConfig`. */
export interface FilaItem {
  id: string;
  /** Solo en `filtro`: RESTRICCION | NOVEDAD. Sin etapa, es un parámetro (o el proceso). */
  etapa?: 'RESTRICCION' | 'NOVEDAD' | string;
  grupo?: string | null;
  nombre: string;
  codigos: string[];
  tipo: string;
  definicion: Record<string, unknown>;
  orden: number;
  /** Solo en `filtro`: pasa a ser `data.on`. */
  activo?: boolean;
  valor: Record<string, unknown>;
  version: number;
  actualizadoPor: string;
  actualizadoNombre?: string;
  actualizadoEn: string;
}

/**
 * `ItemConfig` de una fila de `filtro` o `parametro_proceso`: `data` = `{ on: activo, ...valor }` (los parámetros no
 * llevan `on`). La conversión no valida: el contenido ya lo validó la API al guardarlo.
 */
export function itemConfigDe(f: FilaItem): ItemConfig {
  const seccion =
    f.etapa === 'RESTRICCION'
      ? 'restricciones'
      : f.etapa === 'NOVEDAD'
        ? 'novedades'
        : f.id === 'proceso'
          ? 'proceso'
          : 'parametros';
  return {
    id: f.id,
    seccion,
    grupo: f.grupo ?? null,
    nombre: f.nombre,
    codigos: f.codigos,
    orden: f.orden,
    version: f.version,
    por: f.actualizadoPor,
    porNombre: f.actualizadoNombre ?? f.actualizadoPor,
    en: f.actualizadoEn,
    tipo: f.tipo,
    definicion: f.definicion,
    data: f.activo === undefined ? f.valor : { on: f.activo, ...f.valor },
  } as ItemConfig;
}

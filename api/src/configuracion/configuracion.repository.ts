import { Injectable } from '@nestjs/common';
import { ItemConfigSchema, SeccionSchema, type ItemConfig } from '@originacion/contracts';
import { SpannerService, type Fila, type Tx } from '../spanner/index.js';

/** Algo que sabe leer: la transacción de `runInTransaction` o, sin ella, el cliente (lectura de un solo uso). */
export type Lector = Pick<Tx, 'consultar'>;

const COLUMNAS_COMUNES = `id, nombre, codigos, tipo, definicion, orden, valor, version,
  actualizado_por, actualizado_nombre, actualizado_en`;
const SQL_FILTROS = `SELECT ${COLUMNAS_COMUNES}, etapa, grupo, activo FROM filtro WHERE eliminado = false`;
const SQL_PARAMETROS = `SELECT ${COLUMNAS_COMUNES} FROM parametro_proceso`;

/** Fila de `filtro` o `parametro_proceso` (JSON y TIMESTAMP ya vienen parseados por el cliente en modo `json`). */
interface FilaItem extends Fila {
  id: string;
  nombre: string;
  codigos: string[];
  tipo: string;
  definicion: Record<string, unknown>;
  orden: number | string;
  valor: Record<string, unknown>;
  version: number | string;
  actualizado_por: string;
  actualizado_nombre: string;
  actualizado_en: string | Date;
}
interface FilaFiltro extends FilaItem {
  etapa: string;
  grupo: string;
  activo: boolean;
}

function fechaIso(valor: string | Date): string {
  return new Date(valor).toISOString();
}

/**
 * Arma el ítem del contrato. `data = {on: activo, ...valor}` en filtros; en parámetros es `valor` tal cual
 * (`proceso` ya guarda `{activo, hasta}`). La forma exacta se valida contra `ItemConfigSchema`.
 */
function aItem(fila: FilaItem, seccion: string, grupo: string | null, data: Record<string, unknown>): ItemConfig {
  const resultado = ItemConfigSchema.safeParse({
    id: fila.id,
    seccion,
    grupo,
    nombre: fila.nombre,
    codigos: fila.codigos,
    tipo: fila.tipo,
    definicion: fila.definicion,
    data,
    orden: Number(fila.orden),
    version: Number(fila.version),
    por: fila.actualizado_por,
    porNombre: fila.actualizado_nombre,
    en: fechaIso(fila.actualizado_en),
  });
  // No se incluyen valores del error: solo qué fila está mal.
  if (!resultado.success) throw new Error(`La configuración guardada del ítem '${fila.id}' no cumple el contrato`);
  return resultado.data;
}

export function filtroAItem(fila: FilaFiltro): ItemConfig {
  const seccion = fila.etapa === 'RESTRICCION' ? 'restricciones' : 'novedades';
  return aItem(fila, seccion, fila.grupo, { on: fila.activo, ...fila.valor });
}

export function parametroAItem(fila: FilaItem): ItemConfig {
  return aItem(fila, fila.id === 'proceso' ? 'proceso' : 'parametros', null, fila.valor);
}

const RANGO_SECCION: ReadonlyMap<string, number> = new Map(SeccionSchema.options.map((s, i) => [s, i]));

/** Restricciones, novedades, parámetros y proceso; dentro de cada sección por `orden` (y `id` para desempatar). */
function ordenar(items: ItemConfig[]): ItemConfig[] {
  return items.sort(
    (a, b) =>
      (RANGO_SECCION.get(a.seccion) ?? 0) - (RANGO_SECCION.get(b.seccion) ?? 0) ||
      a.orden - b.orden ||
      a.id.localeCompare(b.id),
  );
}

@Injectable()
export class ConfiguracionRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** Versión global de la configuración (`config_estado`, fila `global`). */
  async leerVersion(tx?: Lector): Promise<number> {
    const [fila] = await (tx ?? this.spanner).consultar<{ version: number | string }>(
      `SELECT version FROM config_estado WHERE id = 'global'`,
    );
    if (fila === undefined) throw new Error('Falta la fila global de config_estado (¿se cargó el seed?)');
    return Number(fila.version);
  }

  /**
   * Ítems de `filtro` (sin eliminados) y `parametro_proceso`, ordenados por sección y `orden`.
   * Con `ids` devuelve solo esos (T2.5 los relee dentro de su transacción pasando `tx`); sin `ids`, todos.
   */
  async leerItems(tx?: Lector, ids?: readonly string[]): Promise<ItemConfig[]> {
    if (ids?.length === 0) return [];
    const lector = tx ?? this.spanner;
    const filtro = ids === undefined ? '' : ' AND id IN UNNEST(@ids)';
    const params = ids === undefined ? undefined : { ids: [...ids] };
    const filtros = await lector.consultar<FilaFiltro>(SQL_FILTROS + filtro, params);
    // En una transacción las lecturas son secuenciales (no hay `Promise.all` sobre la misma `tx`).
    const parametros = await lector.consultar<FilaItem>(
      SQL_PARAMETROS + (ids === undefined ? '' : ' WHERE id IN UNNEST(@ids)'),
      params,
    );
    return ordenar([...filtros.map(filtroAItem), ...parametros.map(parametroAItem)]);
  }
}

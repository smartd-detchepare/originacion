import { Injectable } from '@nestjs/common';
import {
  ItemConfigSchema,
  SeccionSchema,
  type DataItem,
  type ItemConfig,
  type Usuario,
  type VentanaBloqueo,
} from '@originacion/contracts';
import { SpannerService, type Fila, type Tx } from '../spanner/index.js';

/** Algo que sabe leer: la transacción de `runInTransaction` o, sin ella, el cliente (lectura de un solo uso). */
export type Lector = Pick<Tx, 'consultar'>;

const COLUMNAS_COMUNES = `id, nombre, codigos, tipo, definicion, orden, valor, version,
  actualizado_por, actualizado_nombre, actualizado_en`;
const SQL_FILTROS = `SELECT ${COLUMNAS_COMUNES}, etapa, grupo, activo FROM mantenedor_config.filtro WHERE eliminado = false`;
const SQL_PARAMETROS = `SELECT ${COLUMNAS_COMUNES} FROM mantenedor_config.parametro_proceso`;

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

/** Nuevo valor de un ítem ya validado. `filtro` = fila de `filtro` (con `activo`); si no, de `parametro_proceso`. */
export interface ActualizacionItem {
  id: string;
  entidad: 'filtro' | 'parametro_proceso';
  /** Versión base que se leyó dentro de la transacción; la fila pasa a `version + 1`. */
  versionBase: number;
  data: DataItem;
}

const SQL_ACTUALIZAR_FILTRO = `
  UPDATE mantenedor_config.filtro
  SET activo = @activo, valor = @valor, version = version + 1,
      actualizado_por = @por, actualizado_nombre = @porNombre, actualizado_en = PENDING_COMMIT_TIMESTAMP()
  WHERE id = @id AND version = @versionBase AND eliminado = false`;
const SQL_ACTUALIZAR_PARAMETRO = `
  UPDATE mantenedor_config.parametro_proceso
  SET valor = @valor, version = version + 1,
      actualizado_por = @por, actualizado_nombre = @porNombre, actualizado_en = PENDING_COMMIT_TIMESTAMP()
  WHERE id = @id AND version = @versionBase`;

const esHora = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23;

@Injectable()
export class ConfiguracionRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** Versión global de la configuración (`config_estado`, fila `global`). */
  async leerVersion(tx?: Lector): Promise<number> {
    const [fila] = await (tx ?? this.spanner).consultar<{ version: number | string }>(
      `SELECT version FROM mantenedor_config.config_estado WHERE id = 'global'`,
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

  /**
   * Ids de `filtro` y `parametro_proceso` modificados en lotes con `config_version > desde`, sin repetir.
   * Solo lee `auditoria` y `lote_cambio`; los valores actuales se leen después con `leerItems`.
   */
  async leerIdsCambiadosDesde(desde: number, tx?: Lector): Promise<string[]> {
    const filas = await (tx ?? this.spanner).consultar<{ entidad_id: string }>(
      `SELECT DISTINCT a.entidad_id
       FROM mantenedor_config.auditoria AS a
       JOIN mantenedor_config.lote_cambio AS l ON l.id = a.lote_id
       WHERE l.config_version > @desde AND a.entidad IN ('filtro', 'parametro_proceso')`,
      { desde },
      { desde: 'int64' },
    );
    return filas.map((f) => f.entidad_id);
  }

  /** Ventana de `p_bloqueo` leída dentro de la transacción; `null` si falta o no es válida (rige la ventana por defecto). */
  async leerBloqueo(tx: Lector): Promise<VentanaBloqueo | null> {
    const [fila] = await tx.consultar<{ valor: { value?: unknown } | null }>(
      `SELECT valor FROM mantenedor_config.parametro_proceso WHERE id = 'p_bloqueo'`,
    );
    const v = fila?.valor?.value;
    return Array.isArray(v) && v.length === 2 && esHora(v[0]) && esHora(v[1]) ? [v[0], v[1]] : null;
  }

  /**
   * Escribe el nuevo valor de cada ítem (`version = version + 1`, autor y `actualizado_en`). Filtros: `activo` = `on`
   * y `valor` = el resto; parámetros y proceso: `valor` = `data`. Si una fila no se actualiza (cambió la versión o
   * desapareció) lanza error: la transacción hace rollback y no queda nada escrito.
   */
  async actualizarItems(tx: Tx, cambios: readonly ActualizacionItem[], usuario: Usuario): Promise<void> {
    for (const c of cambios) {
      const datos = c.data as Record<string, unknown>;
      const { on, ...valor } = datos;
      const filtro = c.entidad === 'filtro';
      const afectadas = await tx.ejecutar(
        filtro ? SQL_ACTUALIZAR_FILTRO : SQL_ACTUALIZAR_PARAMETRO,
        {
          id: c.id,
          versionBase: c.versionBase,
          valor: JSON.stringify(filtro ? valor : datos),
          por: usuario.correo,
          porNombre: usuario.nombre,
          ...(filtro ? { activo: on === true } : {}),
        },
        { versionBase: 'int64', valor: 'json' },
      );
      if (afectadas !== 1) throw new Error(`No se pudo actualizar el ítem '${c.id}'`);
    }
  }

  /** Suma 1 a `config_estado.version` (fila `global`) y devuelve la nueva versión. */
  async incrementarVersion(tx: Tx): Promise<number> {
    const nueva = (await this.leerVersion(tx)) + 1;
    await tx.ejecutar(
      `UPDATE mantenedor_config.config_estado SET version = @nueva, actualizado_en = PENDING_COMMIT_TIMESTAMP() WHERE id = 'global'`,
      { nueva },
      { nueva: 'int64' },
    );
    return nueva;
  }
}

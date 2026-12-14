import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  construirPropuesta,
  generarWhere,
  hoyISO,
  seccionesPublicables,
  ZONA_NEGOCIO,
  type ColumnaMetadata,
  type ExcepcionPublicable,
  type ItemConfig,
} from '@originacion/contracts';
import type { Env } from '../config/env.schema.js';
import type { Tx } from '../spanner/index.js';
import { planificarPublicacion, type Publicado } from './comparacion.js';
import { PublicacionRepository } from './publicacion.repository.js';

/** Lo que se lee ANTES de cualquier DML de la transacción (Spanner no deja releer una tabla ya escrita). */
export interface LecturaPrevia {
  metadata: ColumnaMetadata[];
  publicado: Publicado;
}

/** La configuración completa con el lote ya aplicado en memoria. `excepciones: null` = no se leyeron (no se tocan). */
export interface LoteEnMemoria {
  items: readonly ItemConfig[];
  excepciones: readonly ExcepcionPublicable[] | null;
}

@Injectable()
export class PublicacionService {
  constructor(
    private readonly repositorio: PublicacionRepository,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get habilitada(): boolean {
    return this.config.get('PUBLICACION_HABILITADA', { infer: true });
  }

  private get excepcionesActivas(): boolean {
    return this.config.get('FEATURE_EXCEPCIONES', { infer: true });
  }

  /**
   * Lee metadata y lo publicado. `conExcepciones`: el guardado trae las excepciones completas. Con la opción apagada
   * también se leen las publicadas, para borrarlas. `null` si la publicación está apagada.
   */
  async leerPrevia(tx: Tx, conExcepciones: boolean): Promise<LecturaPrevia | null> {
    if (!this.habilitada) return null;
    const metadata = await this.repositorio.leerMetadata(tx);
    const publicado = await this.repositorio.leerPublicado(tx, conExcepciones || !this.excepcionesActivas);
    return { metadata, publicado };
  }

  /** Traduce la configuración final y deja lo publicado igual, dentro de la misma transacción. */
  async publicar(
    tx: Tx,
    previa: LecturaPrevia | null,
    lote: LoteEnMemoria,
    usuario: { correo: string },
    ahora: Date,
  ): Promise<void> {
    if (previa === null) return;
    const hoy = hoyISO(ahora, ZONA_NEGOCIO);
    const propuesta = construirPropuesta({
      ...seccionesPublicables(lote.items),
      excepciones: [...(lote.excepciones ?? [])],
      metadata: previa.metadata,
      hoy,
      incluir: { excepciones: this.excepcionesActivas && lote.excepciones !== null },
    });
    // Con la opción apagada se borran las publicadas; con ella encendida y sin lectura de excepciones no se tocan.
    const publicado: Publicado = {
      ...previa.publicado,
      excepciones: this.excepcionesActivas && lote.excepciones === null ? null : previa.publicado.excepciones,
    };
    await this.repositorio.aplicar(
      tx,
      planificarPublicacion(propuesta, publicado, hoy, { ahora, usuario: usuario.correo }),
    );
    await this.guardarFiltroSql(tx, hoy, usuario.correo);
  }

  /**
   * Deja en `MANTENEDOR_FILTRO_SQL` el WHERE de lo que quedó publicado, en la misma transacción. Se relee lo publicado
   * después del DML (Spanner entrega lo escrito en la misma transacción), así el texto sale de las tablas y no de la
   * memoria. Solo agrega fila si el texto cambió respecto de la última (la nueva queda con `estado = true` y las anteriores en `false`; si no cambió y la última estaba en `false`, se marca vigente); la primera línea (fecha de generación) no cuenta.
   */
  private async guardarFiltroSql(tx: Tx, hoy: string, correo: string): Promise<void> {
    const ultimo = await this.repositorio.leerUltimoFiltroSql(tx);
    const publicado = await this.repositorio.leerParaWhere(tx, hoy);
    const { sql, avisos } = generarWhere({
      fecha: hoy,
      ...publicado,
      incluirNovedades: false,
      excepcionesConFecha: true,
    });
    if (ultimo !== null && sinEncabezadoDeFecha(ultimo.sql_where) === sinEncabezadoDeFecha(sql)) {
      // Sin cambios: no hay fila nueva, pero la última debe quedar vigente (base recién migrada a V009).
      if (!ultimo.estado) {
        await this.repositorio.apagarEstadoFiltroSql(tx);
        await this.repositorio.marcarVigenteFiltroSql(tx, ultimo.generado_en);
      }
      return;
    }
    // Con cambios: las anteriores pasan a false antes del INSERT (después del commit timestamp no se puede tocar la tabla).
    await this.repositorio.apagarEstadoFiltroSql(tx);
    await this.repositorio.insertarFiltroSql(tx, sql, avisos, correo);
  }
}

/** El texto sin su primera línea (`-- Filtro ... generado el AAAA-MM-DD`), para comparar solo lo que cambia el filtro. */
export function sinEncabezadoDeFecha(sql: string): string {
  return sql.slice(sql.indexOf('\n') + 1);
}

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  construirPropuesta,
  hoyISO,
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
      filtros: lote.items.filter((i) => i.seccion === 'restricciones' || i.seccion === 'novedades'),
      parametros: lote.items.filter((i) => i.seccion === 'parametros' || i.seccion === 'proceso'),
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
  }
}

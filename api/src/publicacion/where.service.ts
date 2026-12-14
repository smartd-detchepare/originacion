import { Injectable } from '@nestjs/common';
import { generarWhere, hoyISO, ZONA_NEGOCIO, type WhereRespuesta } from '@originacion/contracts';
import { Reloj } from '../common/reloj.js';
import { SpannerService } from '../spanner/index.js';
import { PublicacionRepository } from './publicacion.repository.js';
import { PublicacionService } from './publicacion.service.js';

/**
 * El WHERE de los tablones para que el Admin lo revise: exactamente el último texto guardado en
 * `MANTENEDOR_FILTRO_SQL` (el mismo que lee el otro sistema). Si la tabla aún está vacía (base recién migrada, sin
 * guardados), lo arma al vuelo con lo publicado, en el mismo modo.
 */
@Injectable()
export class WhereService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repositorio: PublicacionRepository,
    private readonly publicacion: PublicacionService,
    private readonly reloj: Reloj,
  ) {}

  async obtener(): Promise<WhereRespuesta> {
    const ahora = this.reloj.ahora();
    const fecha = hoyISO(ahora, ZONA_NEGOCIO);
    if (!this.publicacion.habilitada) {
      return {
        fecha,
        generado_en: null,
        sql: '',
        avisos: ['La publicación está deshabilitada en este ambiente: no hay configuración publicada.'],
      };
    }
    return this.spanner.leerEnSnapshot(async (lector) => {
      const guardado = await this.repositorio.leerUltimoFiltroSql(lector);
      if (guardado !== null) {
        return {
          fecha: hoyISO(new Date(guardado.generado_en), ZONA_NEGOCIO),
          generado_en: guardado.generado_en,
          sql: guardado.sql_where,
          avisos: guardado.avisos,
        };
      }
      const publicado = await this.repositorio.leerParaWhere(lector, fecha);
      const { sql, avisos } = generarWhere({
        fecha,
        ...publicado,
        incluirNovedades: false,
        excepcionesConFecha: true,
      });
      return { fecha, generado_en: null, sql, avisos };
    });
  }
}

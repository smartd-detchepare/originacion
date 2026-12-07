import { Injectable } from '@nestjs/common';
import { generarWhere, hoyISO, ZONA_NEGOCIO, type WhereRespuesta } from '@originacion/contracts';
import { Reloj } from '../common/reloj.js';
import { SpannerService } from '../spanner/index.js';
import { PublicacionRepository } from './publicacion.repository.js';
import { PublicacionService } from './publicacion.service.js';

/** El WHERE de los tablones según lo último publicado (solo reglas de restricciones), para que el Admin lo revise. */
@Injectable()
export class WhereService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repositorio: PublicacionRepository,
    private readonly publicacion: PublicacionService,
    private readonly reloj: Reloj,
  ) {}

  async obtener(): Promise<WhereRespuesta> {
    const fecha = hoyISO(this.reloj.ahora(), ZONA_NEGOCIO);
    if (!this.publicacion.habilitada) {
      return {
        fecha,
        sql: '',
        avisos: ['La publicación está deshabilitada en este ambiente: no hay configuración publicada.'],
      };
    }
    const publicado = await this.spanner.leerEnSnapshot((lector) => this.repositorio.leerParaWhere(lector, fecha));
    const { sql, avisos } = generarWhere({ fecha, ...publicado, incluirNovedades: false });
    return { fecha, sql, avisos };
  }
}

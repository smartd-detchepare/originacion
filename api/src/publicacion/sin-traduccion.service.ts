import { Injectable } from '@nestjs/common';
import {
  construirPropuesta,
  hoyISO,
  restriccionesSinCondiciones,
  seccionesPublicables,
  ZONA_NEGOCIO,
  type SinTraduccionRespuesta,
} from '@originacion/contracts';
import { Reloj } from '../common/reloj.js';
import { ConfiguracionRepository } from '../configuracion/configuracion.repository.js';
import { SpannerService } from '../spanner/index.js';
import { PublicacionRepository } from './publicacion.repository.js';
import { PublicacionService } from './publicacion.service.js';

/** Qué restricciones se publican sin condiciones (el proceso no las aplica), para avisarlo en la pantalla. */
@Injectable()
export class SinTraduccionService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly configuracion: ConfiguracionRepository,
    private readonly repositorio: PublicacionRepository,
    private readonly publicacion: PublicacionService,
    private readonly reloj: Reloj,
  ) {}

  async obtener(): Promise<SinTraduccionRespuesta> {
    if (!this.publicacion.habilitada) return { ids: [] };
    const { items, metadata } = await this.spanner.leerEnSnapshot(async (lector) => ({
      items: await this.configuracion.leerItems(lector),
      metadata: await this.repositorio.leerMetadata(lector),
    }));
    // Las excepciones no cambian las reglas.
    const propuesta = construirPropuesta({
      ...seccionesPublicables(items),
      excepciones: [],
      metadata,
      hoy: hoyISO(this.reloj.ahora(), ZONA_NEGOCIO),
      incluir: { excepciones: false },
    });
    return { ids: restriccionesSinCondiciones(propuesta) };
  }
}

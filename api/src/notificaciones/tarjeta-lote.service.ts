import { Injectable } from '@nestjs/common';
import type { ItemTexto } from '@originacion/contracts';
import {
  construirTarjeta,
  type CambioExcepcion,
  type CambioItem,
  type CambioLote,
  type MensajeTeams,
} from './tarjeta.js';
import { NotificacionesRepository, type FilaEntradaNotificacion } from './notificaciones.repository.js';

const SECCIONES_ITEM = new Set(['restricciones', 'novedades', 'parametros', 'proceso']);

function aCambio(fila: FilaEntradaNotificacion): CambioLote {
  if (fila.entidad === 'excepcion_rut') {
    const c: CambioExcepcion = {
      clase: 'excepcion',
      accion: fila.accion,
      rut: fila.entidad_id,
      antes: fila.antes,
      despues: fila.despues,
    };
    return c;
  }
  const tieneItem = fila.nombre !== null && fila.tipo !== null && fila.definicion !== null;
  const c: CambioItem = {
    clase: 'item',
    seccion: SECCIONES_ITEM.has(fila.seccion) ? (fila.seccion as CambioItem['seccion']) : 'restricciones',
    accion: fila.accion,
    item: tieneItem
      ? {
          tipo: fila.tipo as ItemTexto['tipo'],
          nombre: fila.nombre as string,
          definicion: fila.definicion as ItemTexto['definicion'],
          ...(fila.codigos ? { codigos: fila.codigos } : {}),
        }
      : null,
    entidadId: fila.entidad_id,
    antes: fila.antes as ItemTexto['data'] | null,
    despues: fila.despues as ItemTexto['data'] | null,
  };
  return c;
}

/** Lee un lote ya confirmado y arma su mensaje de Teams. Lo comparten el notificador real y el outbox local. */
@Injectable()
export class TarjetaLoteService {
  constructor(private readonly repositorio: NotificacionesRepository) {}

  /** `null` si el lote no existe. */
  async armar(loteId: string, urlBase: string): Promise<MensajeTeams | null> {
    const lote = await this.repositorio.leerLote(loteId);
    if (lote === null) return null;
    const entradas = await this.repositorio.leerEntradas(loteId);
    return construirTarjeta({
      loteId,
      autor: { nombre: lote.usuario_nombre, correo: lote.usuario, rol: lote.rol },
      comentario: lote.comentario,
      en: new Date(lote.commit_ts),
      cambios: entradas.map(aCambio),
      urlBase,
    });
  }
}

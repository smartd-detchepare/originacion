import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ActividadFiltrosSchema,
  ActividadRespuestaSchema,
  ResumenQuerySchema,
  ResumenRespuestaSchema,
  type ActividadRespuesta,
  type Evento,
  type ResumenRespuesta,
  type SeccionActividad,
  type TipoEvento,
} from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

const BASE = '/api/v1/actividad';

/** Tamaño de página al recorrer todo el listado (el máximo que admite la API). */
export const TAMANO_PAGINA_MAX = 200;

/** Filtros de `GET /actividad` (`ActividadFiltrosSchema` los valida antes de enviar). */
export interface ConsultaActividad {
  desde?: string;
  hasta?: string;
  tipo?: TipoEvento;
  usuario?: string;
  seccion?: SeccionActividad;
  q?: string;
  pagina?: number;
  tamano?: number;
}

/** Cliente HTTP del registro de actividad. Consultas y respuestas se validan con los esquemas de `@originacion/contracts`. */
@Injectable({ providedIn: 'root' })
export class ActividadApi {
  private readonly http = inject(HttpClient);

  /** `GET /actividad/resumen?desde&hasta`: KPI con su período anterior y las series de los 3 gráficos. `ejecucionesPorDia` se conserva en el contrato, pero la pantalla ya no la usa (se quitó el gráfico el 18-11-2026). */
  async resumen(desde: string, hasta: string): Promise<ResumenRespuesta> {
    const q = ResumenQuerySchema.parse({ desde, hasta });
    const params = new HttpParams().set('desde', q.desde).set('hasta', q.hasta);
    return ResumenRespuestaSchema.parse(await firstValueFrom(this.http.get<unknown>(`${BASE}/resumen`, { params })));
  }

  /** `GET /actividad`: una página de eventos, del más reciente al más antiguo. */
  async listar(consulta: ConsultaActividad): Promise<ActividadRespuesta> {
    const f = ActividadFiltrosSchema.parse(consulta);
    let params = new HttpParams().set('pagina', String(f.pagina)).set('tamano', String(f.tamano));
    for (const [clave, valor] of [
      ['desde', f.desde],
      ['hasta', f.hasta],
      ['tipo', f.tipo],
      ['usuario', f.usuario],
      ['seccion', f.seccion],
      ['q', f.q],
    ] as const) {
      if (valor !== undefined && valor !== '') {
        params = params.set(clave, valor);
      }
    }
    return ActividadRespuestaSchema.parse(await firstValueFrom(this.http.get<unknown>(BASE, { params })));
  }

  /** Todos los eventos que cumplen `consulta` (recorre las páginas de 200; ignora `pagina` y `tamano`). */
  async listarTodos(consulta: ConsultaActividad): Promise<Evento[]> {
    const todos = new Map<string, Evento>();
    for (let pagina = 1; ; pagina++) {
      const { items, total } = await this.listar({ ...consulta, pagina, tamano: TAMANO_PAGINA_MAX });
      // Un evento nuevo corre el OFFSET y una fila puede venir en dos páginas: se deduplica por id.
      items.forEach((e) => todos.set(e.id, e));
      if (items.length === 0 || todos.size >= total) {
        return [...todos.values()];
      }
    }
  }
}

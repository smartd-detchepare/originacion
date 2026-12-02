import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { DescripcionesColumnasRespuestaSchema } from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

/**
 * Descripción de las columnas de las restricciones (`GET /variables/descripciones`, todos los roles). Se pide una sola
 * vez, la primera vez que se abre el modal de columnas, y queda en memoria. Si falla, el modal funciona sin descripciones.
 */
@Injectable({ providedIn: 'root' })
export class DescripcionesColumnasApi {
  private readonly http = inject(HttpClient);
  private readonly _descripciones = signal<Readonly<Record<string, string>>>({});
  private pedida = false;

  /** Columna → descripción; vacío mientras no llega (o si la petición falló). */
  readonly descripciones = this._descripciones.asReadonly();

  /** Pide las descripciones la primera vez; las llamadas siguientes no hacen nada. */
  async cargar(): Promise<void> {
    if (this.pedida) return;
    this.pedida = true;
    try {
      const crudo = await firstValueFrom(this.http.get<unknown>('/api/v1/variables/descripciones'));
      this._descripciones.set(DescripcionesColumnasRespuestaSchema.parse(crudo).descripciones);
    } catch {
      // Sin descripciones el modal sigue funcionando con solo el nombre de la columna.
    }
  }
}

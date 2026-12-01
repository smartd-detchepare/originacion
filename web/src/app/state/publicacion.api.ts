import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SinTraduccionRespuestaSchema, type SinTraduccionRespuesta } from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

/** Cliente HTTP de la publicación al proceso. La respuesta se valida con el esquema de `@originacion/contracts`. */
@Injectable({ providedIn: 'root' })
export class PublicacionApi {
  private readonly http = inject(HttpClient);

  /** `GET /publicacion/sin-traduccion`: ids de las restricciones que el proceso no aplica. */
  async sinTraduccion(): Promise<SinTraduccionRespuesta> {
    const crudo = await firstValueFrom(this.http.get<unknown>('/api/v1/publicacion/sin-traduccion'));
    return SinTraduccionRespuestaSchema.parse(crudo);
  }
}

import { z } from 'zod';

/** `GET /publicacion/sin-traduccion`: ids de las restricciones que el proceso no aplica (se publican sin condiciones). */
export const SinTraduccionRespuestaSchema = z.object({ ids: z.array(z.string()) });
export type SinTraduccionRespuesta = z.infer<typeof SinTraduccionRespuestaSchema>;

/** `GET /publicacion/where` (solo Admin): el WHERE de los tablones con la última configuración guardada y publicada, tal como quedó en `MANTENEDOR_FILTRO_SQL`. */
export const WhereRespuestaSchema = z.object({
  /** Día (AAAA-MM-DD, Santiago) en que se generó el texto. */
  fecha: z.string(),
  /** Instante exacto (ISO UTC) del guardado que lo generó; `null` si se armó al vuelo porque aún no hay guardados. */
  generado_en: z.string().nullable(),
  sql: z.string(),
  avisos: z.array(z.string()),
});
export type WhereRespuesta = z.infer<typeof WhereRespuestaSchema>;

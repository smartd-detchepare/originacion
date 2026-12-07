import { z } from 'zod';

/** `GET /publicacion/sin-traduccion`: ids de las restricciones que el proceso no aplica (se publican sin condiciones). */
export const SinTraduccionRespuestaSchema = z.object({ ids: z.array(z.string()) });
export type SinTraduccionRespuesta = z.infer<typeof SinTraduccionRespuestaSchema>;

/** `GET /publicacion/where` (solo Admin): el WHERE de los tablones con la última configuración guardada y publicada. */
export const WhereRespuestaSchema = z.object({
  fecha: z.string(),
  sql: z.string(),
  avisos: z.array(z.string()),
});
export type WhereRespuesta = z.infer<typeof WhereRespuestaSchema>;

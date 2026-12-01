import { z } from 'zod';

/** `GET /publicacion/sin-traduccion`: ids de las restricciones que el proceso no aplica (se publican sin condiciones). */
export const SinTraduccionRespuestaSchema = z.object({ ids: z.array(z.string()) });
export type SinTraduccionRespuesta = z.infer<typeof SinTraduccionRespuestaSchema>;

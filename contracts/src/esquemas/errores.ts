import { z } from 'zod';

/** Formato de error común: `code` y `message` más el detalle propio de cada error. */
export const ErrorComunSchema = z.looseObject({
  code: z.string().min(1),
  message: z.string().optional(),
  requestId: z.string().optional(),
});
export type ErrorComun = z.infer<typeof ErrorComunSchema>;

export const ValidacionRespuestaSchema = z.object({
  code: z.literal('VALIDACION'),
  message: z.string().optional(),
  requestId: z.string().optional(),
  errores: z.array(z.object({ ruta: z.string(), mensaje: z.string() })),
});
export type ValidacionRespuesta = z.infer<typeof ValidacionRespuestaSchema>;

export const SinPermisoRespuestaSchema = z.object({
  code: z.literal('SIN_PERMISO'),
  message: z.string().optional(),
  requestId: z.string().optional(),
});
export type SinPermisoRespuesta = z.infer<typeof SinPermisoRespuestaSchema>;

/** 423: edición bloqueada por la ventana horaria (`desde` y `hasta` son horas 0–23). */
export const BloqueoRespuestaSchema = z.object({
  code: z.literal('EDICION_BLOQUEADA'),
  message: z.string().optional(),
  requestId: z.string().optional(),
  desde: z.number().int().min(0).max(23),
  hasta: z.number().int().min(0).max(23),
  hastaIso: z.iso.datetime({ offset: true }),
});
export type BloqueoRespuesta = z.infer<typeof BloqueoRespuestaSchema>;

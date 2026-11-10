import { z } from 'zod';
import { DataItemSchema, ItemConfigSchema, VersionServidorSchema } from '../dominio/item.js';

export const CambioItemSchema = z.object({
  id: z.string().min(1).max(80), // 'r_renta_min' | 'proceso' | ...
  version: z.number().int().positive(), // la versión que el usuario leyó (base)
  data: DataItemSchema, // la API además valida contra la definición del ítem
  sobrescribe: z.string().max(200).optional(), // 'Ana Rojas v7' si resolvió un conflicto conservando lo suyo
});
export type CambioItem = z.infer<typeof CambioItemSchema>;

export const GuardarCambiosSchema = z.object({
  comentario: z.string().trim().max(500).optional(),
  cambios: z.array(CambioItemSchema).min(1).max(200),
});
export type GuardarCambios = z.infer<typeof GuardarCambiosSchema>;

/** 200 */
export const GuardarCambiosRespuestaSchema = z.object({
  items: z.array(ItemConfigSchema),
  configVersion: z.number().int().nonnegative(),
  loteId: z.uuid(),
});
export type GuardarCambiosRespuesta = z.infer<typeof GuardarCambiosRespuestaSchema>;

/** 409: no se guardó nada; trae la versión del servidor de cada ítem en conflicto. */
export const ConflictoRespuestaSchema = z.object({
  code: z.literal('CONFLICTO'),
  message: z.string().optional(),
  requestId: z.string().optional(),
  conflictos: z.array(z.object({ id: z.string().min(1).max(80), servidor: VersionServidorSchema })).min(1),
});
export type ConflictoRespuesta = z.infer<typeof ConflictoRespuestaSchema>;

// 423 (EDICION_BLOQUEADA), 400 (VALIDACION) y 403 (SIN_PERMISO): ver `errores.ts`.
export { BloqueoRespuestaSchema, SinPermisoRespuestaSchema, ValidacionRespuestaSchema } from './errores.js';

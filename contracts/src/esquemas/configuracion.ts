import { z } from 'zod';
import { ItemConfigSchema, MarcaTiempoSchema } from '../dominio/item.js';

/** `GET /configuracion`: todos los ítems, la versión global y la hora del servidor. */
export const ConfiguracionRespuestaSchema = z.object({
  items: z.array(ItemConfigSchema),
  configVersion: z.number().int().nonnegative(),
  ahora: MarcaTiempoSchema,
});
export type ConfiguracionRespuesta = z.infer<typeof ConfiguracionRespuestaSchema>;

/** `GET /configuracion/cambios?desde=`: solo los ítems posteriores a esa versión (lista vacía si no hay). */
export const SyncQuerySchema = z.object({ desde: z.coerce.number().int().nonnegative() });
export type SyncQuery = z.infer<typeof SyncQuerySchema>;
export const SyncRespuestaSchema = ConfiguracionRespuestaSchema;
export type SyncRespuesta = ConfiguracionRespuesta;

/** `GET /config.json`: configuración de runtime para Angular. */
export const ConfigRuntimeSchema = z.object({
  authMode: z.enum(['local', 'entra']),
  clientId: z.string(),
  tenantId: z.string(),
  scope: z.string(),
  features: z.record(z.string(), z.boolean()),
  pollMs: z.number().int().positive(),
});
export type ConfigRuntime = z.infer<typeof ConfigRuntimeSchema>;

/** `GET /health`. */
export const HealthSchema = z.object({
  status: z.enum(['ok', 'degradado']),
  spanner: z.enum(['ok', 'error']),
});
export type Health = z.infer<typeof HealthSchema>;

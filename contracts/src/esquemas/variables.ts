import { z } from 'zod';
import { MarcaTiempoSchema } from '../dominio/item.js';

/**
 * Una columna de la metadata de los tablones (`METADATA_TABLONES_ORIGINACION`). El catálogo de variables es de solo
 * lectura: lista esta tabla tal como la carga ingeniería de datos (doc 17).
 */
export const ColumnaMetadataSchema = z.object({
  tabla: z.string(),
  columna: z.string(),
  posicion: z.number().int().nullable(),
  tipoDato: z.string().nullable(),
  anulable: z.boolean().nullable(),
  descripcion: z.string().nullable(),
  fechaCarga: MarcaTiempoSchema.nullable(),
  /**
   * Uso en las reglas (mismo criterio que la publicación). `enRestriccion`: alguna restricción no eliminada (esté
   * activa o no) lista la columna, comparando solo el nombre. `enNovedad`: alguna novedad no eliminada del mismo
   * tablón la lista.
   */
  enRestriccion: z.boolean(),
  enNovedad: z.boolean(),
});
/** (`ColumnaMetadata` ya es la forma mínima que usa la publicación, en `publicacion/propuesta`.) */
export type ColumnaMetadataCatalogo = z.infer<typeof ColumnaMetadataSchema>;

/**
 * `GET /variables?tabla&q&uso`. Trae toda la metadata del tablón pedido (o de todos), sin paginar (~400 columnas).
 * `q` busca en el nombre de la columna y en su descripción, sin distinguir mayúsculas.
 */
export const VariablesQuerySchema = z.object({
  tabla: z
    .string()
    .trim()
    .max(80)
    .regex(/^[A-Za-z0-9_]+$/, 'El tablón solo admite letras, números y guion bajo')
    .optional(),
  q: z.string().trim().max(100).optional(),
  /**
   * Uso en las reglas. `con`: en restricción o en novedad. `sin`: en ninguna. `restriccion`: en restricción, tenga o no
   * novedad. `novedad`: en novedad, tenga o no restricción.
   */
  uso: z.enum(['con', 'sin', 'restriccion', 'novedad']).optional(),
});
export type VariablesQuery = z.infer<typeof VariablesQuerySchema>;

/** `tablas`: el conteo por tablón de TODA la metadata (sin filtros), para el filtro de la pantalla. */
export const VariablesRespuestaSchema = z.object({
  items: z.array(ColumnaMetadataSchema),
  total: z.number().int().nonnegative(),
  tablas: z.array(z.object({ tabla: z.string(), total: z.number().int().nonnegative() })),
});
export type VariablesRespuesta = z.infer<typeof VariablesRespuestaSchema>;

/** `GET /variables/descripciones` (todos los roles): descripción de las columnas que usa alguna restricción. La clave es el nombre de la columna. */
export const DescripcionesColumnasRespuestaSchema = z.object({ descripciones: z.record(z.string(), z.string()) });
export type DescripcionesColumnasRespuesta = z.infer<typeof DescripcionesColumnasRespuestaSchema>;

import { z } from 'zod';
import { MarcaTiempoSchema } from '../dominio/item.js';

/** Diccionario al que pertenece la variable (agrupa el catálogo). */
export const DiccionarioVariableSchema = z.enum(['BANCO', 'CMF', 'ESTRATEGIA', 'COMERCIAL', 'RENTA']);
export type DiccionarioVariable = z.infer<typeof DiccionarioVariableSchema>;

export const TipoVariableSchema = z.enum(['literal', 'rango']);
export type TipoVariable = z.infer<typeof TipoVariableSchema>;

/** Campo del tablón: letras, números y guion bajo (como `BCO_DEU_CON_CUO`). Se compara sin distinguir mayúsculas. */
const CodigoSchema = z
  .string()
  .trim()
  .min(1, 'El código es obligatorio')
  .max(80, 'El código admite hasta 80 caracteres')
  .regex(/^[A-Za-z0-9_]+$/, 'El código solo admite letras, números y guion bajo');
const NombreSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio')
  .max(200, 'El nombre admite hasta 200 caracteres');
const DescripcionSchema = z.string().trim().max(500, 'La descripción admite hasta 500 caracteres');

/** Ficha del catálogo tal como la devuelve la API (solo fichas no eliminadas). */
export const VariableSchema = z.object({
  id: z.string().min(1).max(36),
  codigo: CodigoSchema,
  nombre: NombreSchema,
  diccionario: DiccionarioVariableSchema,
  tipo: TipoVariableSchema,
  descripcion: DescripcionSchema,
  activa: z.boolean(),
  version: z.number().int().positive(),
  creadoEn: MarcaTiempoSchema,
  actualizadoEn: MarcaTiempoSchema,
  actualizadoPor: z.string().min(1).max(256),
});
export type Variable = z.infer<typeof VariableSchema>;

/**
 * `GET /variables?diccionario&q`. El listado trae siempre las fichas no eliminadas, activas e inactivas (la pantalla
 * las distingue con el switch), sin paginar: el catálogo es pequeño (~125 fichas). `q` busca en código, nombre y
 * descripción sin distinguir mayúsculas.
 */
export const VariablesQuerySchema = z.object({
  diccionario: DiccionarioVariableSchema.optional(),
  q: z.string().trim().max(100).optional(),
});
export type VariablesQuery = z.infer<typeof VariablesQuerySchema>;

export const VariablesRespuestaSchema = z.object({
  items: z.array(VariableSchema),
  total: z.number().int().nonnegative(),
});
export type VariablesRespuesta = z.infer<typeof VariablesRespuestaSchema>;

/** `POST /variables`. */
export const CrearVariableSchema = z.object({
  codigo: CodigoSchema,
  nombre: NombreSchema,
  diccionario: DiccionarioVariableSchema,
  tipo: TipoVariableSchema,
  descripcion: DescripcionSchema.default(''),
  activa: z.boolean().default(true),
});
export type CrearVariable = z.infer<typeof CrearVariableSchema>;

/**
 * `PATCH /variables/:id`: solo los campos que cambian, más la `version` que el usuario leyó (base del control
 * optimista). Activar o desactivar es un cambio de `activa`.
 */
export const EditarVariableSchema = z
  .object({
    version: z.number().int().positive(),
    codigo: CodigoSchema.optional(),
    nombre: NombreSchema.optional(),
    diccionario: DiccionarioVariableSchema.optional(),
    tipo: TipoVariableSchema.optional(),
    descripcion: DescripcionSchema.optional(),
    activa: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).some((k) => k !== 'version' && v[k as keyof typeof v] !== undefined), {
    message: 'Debe haber al menos un campo para modificar',
  });
export type EditarVariable = z.infer<typeof EditarVariableSchema>;

/** `DELETE /variables/:id?version=N`: borrado lógico con la versión que el usuario leyó. */
export const EliminarVariableQuerySchema = z.object({
  version: z.coerce.number().int().positive(),
});
export type EliminarVariableQuery = z.infer<typeof EliminarVariableQuerySchema>;

/** 201 (crear) y 200 (editar): la ficha con su nueva versión y el lote de auditoría. */
export const VariableEscrituraRespuestaSchema = z.object({
  variable: VariableSchema,
  loteId: z.uuid(),
});
export type VariableEscrituraRespuesta = z.infer<typeof VariableEscrituraRespuestaSchema>;

/** 200 (eliminar). */
export const VariableEliminadaRespuestaSchema = z.object({
  id: z.string().min(1).max(36),
  loteId: z.uuid(),
});
export type VariableEliminadaRespuesta = z.infer<typeof VariableEliminadaRespuestaSchema>;

/** 409: no se escribió nada. `servidor` es la ficha actual, o null si otro administrador ya la eliminó. */
export const ConflictoVariableRespuestaSchema = z.object({
  code: z.literal('CONFLICTO'),
  message: z.string().optional(),
  requestId: z.string().optional(),
  servidor: VariableSchema.nullable(),
});
export type ConflictoVariableRespuesta = z.infer<typeof ConflictoVariableRespuestaSchema>;

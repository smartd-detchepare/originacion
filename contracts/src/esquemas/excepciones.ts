import { z } from 'zod';
import { FechaSchema, MarcaTiempoSchema } from '../dominio/item.js';

/**
 * RUT en forma normalizada (`12345678-K`: sin puntos, guion y DV en mayúscula).
 * Solo valida la forma; el dígito verificador se valida con `normRut` / `RutValidoSchema` (`reglas/rut.ts`).
 */
export const RutSchema = z.string().regex(/^\d{7,8}-[\dK]$/, 'RUT inválido');

export const TipoExcepcionSchema = z.enum(['SIEMPRE', 'NUNCA']);
export type TipoExcepcion = z.infer<typeof TipoExcepcionSchema>;

const MotivoSchema = z.string().trim().min(1).max(200);

export const ExcepcionSchema = z.object({
  rut: RutSchema,
  tipo: TipoExcepcionSchema,
  motivo: MotivoSchema,
  vigenteHasta: FechaSchema.nullable(),
  estado: z.enum(['vigente', 'vencida']),
  version: z.number().int().positive(),
  creadoPor: z.string().min(1).max(256),
  creadoNombre: z.string().min(1).max(200),
  creadoEn: MarcaTiempoSchema,
  actualizadoPor: z.string().min(1).max(256),
  actualizadoEn: MarcaTiempoSchema,
});
export type Excepcion = z.infer<typeof ExcepcionSchema>;

/** `GET /excepciones?q&tipo&pagina&tamano` */
export const ExcepcionesQuerySchema = z.object({
  q: z.string().trim().max(50).optional(),
  tipo: TipoExcepcionSchema.optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(200).default(25),
});
export type ExcepcionesQuery = z.infer<typeof ExcepcionesQuerySchema>;

export const ExcepcionesRespuestaSchema = z.object({
  items: z.array(ExcepcionSchema),
  total: z.number().int().nonnegative(),
  pagina: z.number().int().min(1),
  tamano: z.number().int().min(1),
});
export type ExcepcionesRespuesta = z.infer<typeof ExcepcionesRespuestaSchema>;

export const AgregarExcepcionSchema = z.object({
  rut: RutSchema,
  tipo: TipoExcepcionSchema,
  motivo: MotivoSchema,
  vigenteHasta: FechaSchema.nullable().default(null),
});
export const EditarExcepcionSchema = AgregarExcepcionSchema.extend({
  version: z.number().int().positive(), // versión del RUT que el usuario leyó
});
export const QuitarExcepcionSchema = z.object({
  rut: RutSchema,
  version: z.number().int().positive(),
});

/** `POST /excepciones/cambios`: agregar, editar y quitar en una sola transacción. */
export const GuardarExcepcionesSchema = z
  .object({
    comentario: z.string().trim().max(500).optional(),
    agregar: z.array(AgregarExcepcionSchema).max(200).default([]),
    editar: z.array(EditarExcepcionSchema).max(200).default([]),
    quitar: z.array(QuitarExcepcionSchema).max(200).default([]),
  })
  .refine((v) => v.agregar.length + v.editar.length + v.quitar.length > 0, {
    message: 'Debe haber al menos un cambio',
  });
export type GuardarExcepciones = z.infer<typeof GuardarExcepcionesSchema>;

/** 200: ruts quitados y excepciones agregadas o editadas con su nueva versión. */
export const GuardarExcepcionesRespuestaSchema = z.object({
  items: z.array(ExcepcionSchema),
  quitados: z.array(RutSchema),
  loteId: z.uuid(),
});
export type GuardarExcepcionesRespuesta = z.infer<typeof GuardarExcepcionesRespuestaSchema>;

/** 409: versión por RUT; no se guardó nada. `servidor` es null si el RUT ya no existe. */
export const ConflictoExcepcionesRespuestaSchema = z.object({
  code: z.literal('CONFLICTO'),
  message: z.string().optional(),
  requestId: z.string().optional(),
  conflictos: z.array(z.object({ rut: RutSchema, servidor: ExcepcionSchema.nullable() })).min(1),
});
export type ConflictoExcepcionesRespuesta = z.infer<typeof ConflictoExcepcionesRespuestaSchema>;

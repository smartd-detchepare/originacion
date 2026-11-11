import { z } from 'zod';
import { FechaSchema, MarcaTiempoSchema } from '../dominio/item.js';
import { normRut } from '../reglas/rut.js';

/**
 * RUT en forma normalizada (`12345678-K`: sin puntos, guion y DV en mayúscula).
 * Solo valida la forma; el dígito verificador lo valida `RutValidoSchema`. El mensaje nunca repite el valor.
 */
export const RutSchema = z.string().regex(/^\d{7,8}-[\dK]$/, 'RUT inválido');

/** RUT normalizado (forma de `RutSchema`) cuyo dígito verificador además es correcto (módulo 11). */
export const RutValidoSchema = RutSchema.refine((r) => normRut(r) === r, 'RUT inválido');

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
  rut: RutValidoSchema,
  tipo: TipoExcepcionSchema,
  motivo: MotivoSchema,
  vigenteHasta: FechaSchema.nullable().default(null),
});
export const EditarExcepcionSchema = AgregarExcepcionSchema.extend({
  version: z.number().int().positive(), // versión del RUT que el usuario leyó
  sobrescribe: z.string().max(200).optional(), // 'Ana Rojas v7' si resolvió un conflicto conservando lo suyo
});
export const QuitarExcepcionSchema = z.object({
  rut: RutValidoSchema,
  version: z.number().int().positive(),
  sobrescribe: z.string().max(200).optional(),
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

/** Lo que el servidor guarda de un RUT, sin el RUT: los errores nunca lo repiten. */
export const ExcepcionServidorSchema = ExcepcionSchema.omit({ rut: true });
export type ExcepcionServidor = z.infer<typeof ExcepcionServidorSchema>;

export const OperacionExcepcionSchema = z.enum(['agregar', 'editar', 'quitar']);
export type OperacionExcepcion = z.infer<typeof OperacionExcepcionSchema>;

/**
 * 409: no se guardó nada. Cada conflicto se identifica por su operación y su posición (`indice`) en el cuerpo
 * enviado, nunca por el RUT (los errores no llevan RUT). `servidor` es la fila actual, o null si el RUT ya no existe.
 * Conflictos: agregar un RUT que ya existe; editar o quitar con otra versión, o un RUT que ya no existe.
 */
export const ConflictoExcepcionesRespuestaSchema = z.object({
  code: z.literal('CONFLICTO'),
  message: z.string().optional(),
  requestId: z.string().optional(),
  conflictos: z
    .array(
      z.object({
        operacion: OperacionExcepcionSchema,
        indice: z.number().int().nonnegative(),
        servidor: ExcepcionServidorSchema.nullable(),
      }),
    )
    .min(1),
});
export type ConflictoExcepcionesRespuesta = z.infer<typeof ConflictoExcepcionesRespuestaSchema>;

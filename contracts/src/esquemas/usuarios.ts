import { z } from 'zod';
import { MarcaTiempoSchema } from '../dominio/item.js';
import { RolSchema } from './auth.js';

/** Correo del usuario: se guarda y compara en minúsculas. */
export const CorreoUsuarioSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'El correo es obligatorio')
  .max(256, 'El correo admite hasta 256 caracteres')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'El correo no es válido');
const NombreSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio')
  .max(200, 'El nombre admite hasta 200 caracteres');

/** Usuario registrado (login simulado, solo `AUTH_MODE=local`) tal como lo devuelve `/usuarios`. */
export const UsuarioRegistradoSchema = z.object({
  id: z.string().min(1).max(36),
  correo: CorreoUsuarioSchema,
  nombre: NombreSchema,
  rol: RolSchema,
  activo: z.boolean(),
  version: z.number().int().positive(),
  creadoEn: MarcaTiempoSchema,
  actualizadoEn: MarcaTiempoSchema,
  actualizadoPor: z.string().min(1).max(256),
});
export type UsuarioRegistrado = z.infer<typeof UsuarioRegistradoSchema>;

/** `GET /usuarios`: todos (activos e inactivos), sin paginar, ordenados por nombre. */
export const UsuariosRespuestaSchema = z.object({
  items: z.array(UsuarioRegistradoSchema),
  total: z.number().int().nonnegative(),
});
export type UsuariosRespuesta = z.infer<typeof UsuariosRespuestaSchema>;

/** `POST /usuarios`. */
export const CrearUsuarioSchema = z.object({
  correo: CorreoUsuarioSchema,
  nombre: NombreSchema,
  rol: RolSchema,
  activo: z.boolean().default(true),
});
export type CrearUsuario = z.infer<typeof CrearUsuarioSchema>;

/** `PATCH /usuarios/:id`: solo los campos que cambian, más la `version` leída. El correo no se edita. */
export const EditarUsuarioSchema = z
  .object({
    version: z.number().int().positive(),
    nombre: NombreSchema.optional(),
    rol: RolSchema.optional(),
    activo: z.boolean().optional(),
  })
  .refine((v) => v.nombre !== undefined || v.rol !== undefined || v.activo !== undefined, {
    message: 'Debe haber al menos un campo para modificar',
  });
export type EditarUsuario = z.infer<typeof EditarUsuarioSchema>;

/** 201 (crear) y 200 (editar). */
export const UsuarioEscrituraRespuestaSchema = z.object({
  usuario: UsuarioRegistradoSchema,
  loteId: z.uuid(),
});
export type UsuarioEscrituraRespuesta = z.infer<typeof UsuarioEscrituraRespuestaSchema>;

/** 409 por versión: `servidor` es el usuario actual. */
export const ConflictoUsuarioRespuestaSchema = z.object({
  code: z.literal('CONFLICTO'),
  message: z.string().optional(),
  requestId: z.string().optional(),
  servidor: UsuarioRegistradoSchema,
});
export type ConflictoUsuarioRespuesta = z.infer<typeof ConflictoUsuarioRespuestaSchema>;

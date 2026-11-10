import { z } from 'zod';

export const RolSchema = z.enum(['Admin', 'Editor', 'Lector']);
export type Rol = z.infer<typeof RolSchema>;

export const UsuarioSchema = z.object({
  correo: z.string().min(3).max(256),
  nombre: z.string().min(1).max(200),
  iniciales: z.string().min(1).max(4),
  rol: RolSchema,
});
export type Usuario = z.infer<typeof UsuarioSchema>;

/** Claims del JWT (Entra ID o token local de desarrollo) que usa la API. */
export const ClaimsSchema = z.object({
  sub: z.string().min(1),
  preferred_username: z.string().min(3).max(256),
  name: z.string().min(1).max(200),
  roles: z.array(RolSchema).min(1),
  iat: z.number().int().optional(),
  exp: z.number().int(),
});
export type Claims = z.infer<typeof ClaimsSchema>;

/** `POST /dev/token` (solo con `AUTH_MODE=local`). */
export const DevTokenRequestSchema = z.object({ correo: z.string().min(3).max(256) });
export type DevTokenRequest = z.infer<typeof DevTokenRequestSchema>;
export const DevTokenRespuestaSchema = z.object({ token: z.string().min(1) });
export type DevTokenRespuesta = z.infer<typeof DevTokenRespuestaSchema>;

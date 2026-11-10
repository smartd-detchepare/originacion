import { RolSchema, UsuarioSchema, type Rol, type Usuario } from '@originacion/contracts';
import { TokenInvalidoError } from './token-verifier.js';

/** De mayor a menor privilegio: si el token trae varios roles, gana el más alto. */
const ROLES_POR_PRIVILEGIO: readonly Rol[] = ['Admin', 'Editor', 'Lector'];

export const ROLES_TODOS: readonly Rol[] = RolSchema.options;

/** El rol más alto de la lista, o `undefined` si no hay ninguno. */
export function rolMasAlto(roles: readonly Rol[]): Rol | undefined {
  return ROLES_POR_PRIVILEGIO.find((rol) => roles.includes(rol));
}

/** Iniciales para el avatar: primera letra del primer y del último nombre ("Pedro Soto" → "PS"). */
export function iniciales(nombre: string): string {
  const partes = nombre.split(/\s+/).filter((p) => p.length > 0);
  const primera = partes[0];
  const ultima = partes[partes.length - 1];
  if (primera === undefined || ultima === undefined) return '?';
  const letras = primera === ultima ? primera.charAt(0) : primera.charAt(0) + ultima.charAt(0);
  return letras.toLocaleUpperCase('es-CL');
}

/** Arma y valida el `Usuario` a partir de los claims ya verificados. Lanza `TokenInvalidoError` si no cumple el contrato. */
export function construirUsuario(correo: unknown, nombre: unknown, rol: Rol): Usuario {
  const resultado = UsuarioSchema.safeParse({
    correo: typeof correo === 'string' ? correo.trim().toLowerCase() : correo,
    nombre,
    iniciales: typeof nombre === 'string' ? iniciales(nombre) : undefined,
    rol,
  });
  if (!resultado.success) throw new TokenInvalidoError();
  return resultado.data;
}

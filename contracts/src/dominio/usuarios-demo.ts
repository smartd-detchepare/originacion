import type { Rol } from '../esquemas/auth.js';

/** Usuario de demostración del entorno local (login de desarrollo y datos del seed). */
export interface UsuarioDemo {
  correo: string;
  nombre: string;
  rol: Rol;
}

/**
 * Usuarios de demo (doc 08, "Login de desarrollo"). El orden coincide con USERS del prototipo:
 * el generador del seed elige por índice, así que no se reordena.
 */
export const USUARIOS_DEMO: readonly [UsuarioDemo, UsuarioDemo, UsuarioDemo, UsuarioDemo] = [
  { correo: 'pedro.soto@demo.local', nombre: 'Pedro Soto', rol: 'Editor' },
  { correo: 'ana.rojas@demo.local', nombre: 'Ana Rojas', rol: 'Editor' },
  { correo: 'luis.perez@demo.local', nombre: 'Luis Pérez', rol: 'Admin' },
  { correo: 'carla.munoz@demo.local', nombre: 'Carla Muñoz', rol: 'Lector' },
];

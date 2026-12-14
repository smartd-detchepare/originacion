import type { UsuarioDemo } from './usuarios-demo.js';

/**
 * Usuarios reales de la carga inicial: van en `02-datos.sql` y el seed los inserta siempre.
 * Después se administran desde la pantalla Usuarios. Los correos van en minúscula (la tabla lo exige).
 * Tras cambiar esta lista hay que regenerar los SQL (`npm run db:exportar-sql`).
 */
export const USUARIOS_INICIALES: readonly UsuarioDemo[] = [
  { correo: 'detchepare@bice.cl', nombre: 'David Etchepare', rol: 'Admin' },
  { correo: 'andres.peralta@bice.cl', nombre: 'Andres Peralta', rol: 'Editor' },
  { correo: 'cesar.garrido_ext@bice.cl', nombre: 'Cesar Garrido', rol: 'Admin' },
  { correo: 'ignacio.salazar@bice.cl', nombre: 'Ignacio Salazar', rol: 'Admin' },
  { correo: 'david.etchepare_ext@bice.cl', nombre: 'David Etchepare (externo)', rol: 'Lector' },
];

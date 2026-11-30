import type { UsuarioRegistrado, UsuariosRespuesta } from '@originacion/contracts';

// Apoyo para las pruebas (no se usa en la aplicación).

export function usuarioDemo(id: string, parcial: Partial<UsuarioRegistrado> = {}): UsuarioRegistrado {
  return {
    id,
    correo: `${id}@demo.local`,
    nombre: `Usuario ${id}`,
    rol: 'Editor',
    activo: true,
    version: 1,
    creadoEn: '2026-07-10T14:00:00.000Z',
    actualizadoEn: '2026-07-10T14:00:00.000Z',
    actualizadoPor: 'carga-inicial',
    ...parcial,
  };
}

export const U_LUIS = usuarioDemo('luis', {
  correo: 'luis.perez@demo.local',
  nombre: 'Luis Pérez',
  rol: 'Admin',
});
export const U_PEDRO = usuarioDemo('pedro', { correo: 'pedro.soto@demo.local', nombre: 'Pedro Soto', version: 2 });
export const U_CARLA = usuarioDemo('carla', {
  correo: 'carla.munoz@demo.local',
  nombre: 'Carla Muñoz',
  rol: 'Lector',
  activo: false,
});

export const LISTA_DEMO: readonly UsuarioRegistrado[] = [U_CARLA, U_LUIS, U_PEDRO];

export function respuestaLista(items: readonly UsuarioRegistrado[] = LISTA_DEMO): UsuariosRespuesta {
  return { items: [...items], total: items.length };
}

export const LOTE_ID = '3f2b8c1e-5d4a-4b7e-9a10-2c6d8e0f1a23';

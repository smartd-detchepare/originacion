import { NotFoundException } from '@nestjs/common';
import type { Usuario, UsuarioRegistrado } from '@originacion/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { AuditoriaService } from '../auditoria/auditoria.service.js';
import type { ConfiguracionRepository } from '../configuracion/configuracion.repository.js';
import type { SpannerService, Tx } from '../spanner/index.js';
import type { UsuariosRepository } from './usuarios.repository.js';
import { UsuariosService } from './usuarios.service.js';

const ADMIN: Usuario = { correo: 'luis.perez@demo.local', nombre: 'Luis Pérez', iniciales: 'LP', rol: 'Admin' };
const registrado = (extra: Partial<UsuarioRegistrado> = {}): UsuarioRegistrado => ({
  id: 'u1',
  correo: 'ana@demo.local',
  nombre: 'Ana',
  rol: 'Editor',
  activo: true,
  version: 1,
  creadoEn: '2026-01-01T00:00:00.000Z',
  actualizadoEn: '2026-01-01T00:00:00.000Z',
  actualizadoPor: 'carga-inicial',
  ...extra,
});

function armar(actual: UsuarioRegistrado | undefined, admins = 1, correoEnUso = false) {
  const repo = {
    listar: vi.fn().mockResolvedValue([registrado()]),
    leer: vi.fn().mockResolvedValue(actual),
    correoEnUso: vi.fn().mockResolvedValue(correoEnUso),
    contarAdminsActivos: vi.fn().mockResolvedValue(admins),
    insertar: vi.fn().mockResolvedValue(undefined),
    actualizar: vi.fn().mockResolvedValue(undefined),
  };
  const registrar = vi.fn().mockResolvedValue('lote-1');
  const spanner = { runInTransaction: (fn: (tx: Tx) => Promise<unknown>) => fn({} as Tx) } as unknown as SpannerService;
  const servicio = new UsuariosService(
    spanner,
    repo as unknown as UsuariosRepository,
    { leerVersion: vi.fn().mockResolvedValue(7) } as unknown as ConfiguracionRepository,
    { registrar } as unknown as AuditoriaService,
  );
  return { servicio, repo, registrar };
}

describe('UsuariosService', () => {
  it('listar devuelve el total', async () => {
    expect(await armar(undefined).servicio.listar()).toMatchObject({ total: 1 });
  });

  it('crear guarda el correo en minúsculas y audita en la sección usuarios', async () => {
    const { servicio, repo, registrar } = armar(registrado({ correo: 'nuevo@demo.local' }));
    await servicio.crear(ADMIN, { correo: ' NUEVO@Demo.local ', nombre: 'Nuevo', rol: 'Lector', activo: true });
    expect(repo.correoEnUso).toHaveBeenCalledWith(expect.anything(), 'nuevo@demo.local');
    expect(repo.insertar.mock.calls[0]?.[2]).toMatchObject({ correo: 'nuevo@demo.local', rol: 'Lector' });
    expect(registrar.mock.calls[0]?.[2].entradas[0]).toMatchObject({
      entidad: 'usuario',
      seccion: 'usuarios',
      accion: 'crear',
      version: 1,
    });
  });

  it('crear con correo repetido es 409 CORREO_DUPLICADO y no escribe', async () => {
    const { servicio, repo, registrar } = armar(undefined, 1, true);
    await expect(
      servicio.crear(ADMIN, { correo: 'ana@demo.local', nombre: 'Ana', rol: 'Editor', activo: true }),
    ).rejects.toMatchObject({ status: 409, response: { code: 'CORREO_DUPLICADO' } });
    expect(repo.insertar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });

  it('editar: inexistente 404, versión distinta 409 con el usuario del servidor, sin cambios 400', async () => {
    await expect(armar(undefined).servicio.editar(ADMIN, 'x', { version: 1, nombre: 'Z' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      armar(registrado({ version: 3 })).servicio.editar(ADMIN, 'u1', { version: 1, nombre: 'Z' }),
    ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICTO', servidor: { version: 3 } } });
    await expect(armar(registrado()).servicio.editar(ADMIN, 'u1', { version: 1, nombre: 'Ana' })).rejects.toMatchObject(
      {
        status: 400,
      },
    );
  });

  it('editar solo activo → acción desactivar/activar; otro cambio → editar', async () => {
    const off = armar(registrado());
    await off.servicio.editar(ADMIN, 'u1', { version: 1, activo: false });
    expect(off.registrar.mock.calls[0]?.[2].entradas[0]).toMatchObject({ accion: 'desactivar', version: 2 });
    const on = armar(registrado({ activo: false }));
    await on.servicio.editar(ADMIN, 'u1', { version: 1, activo: true });
    expect(on.registrar.mock.calls[0]?.[2].entradas[0]).toMatchObject({ accion: 'activar' });
    const rol = armar(registrado());
    await rol.servicio.editar(ADMIN, 'u1', { version: 1, rol: 'Lector', activo: false });
    expect(rol.registrar.mock.calls[0]?.[2].entradas[0]).toMatchObject({ accion: 'editar' });
  });

  it('no deja el sistema sin Admin activo: desactivar o cambiar el rol del último es 409 ULTIMO_ADMIN', async () => {
    for (const cambio of [{ activo: false }, { rol: 'Editor' as const }]) {
      const { servicio, repo, registrar } = armar(registrado({ rol: 'Admin' }), 1);
      await expect(servicio.editar(ADMIN, 'u1', { version: 1, ...cambio })).rejects.toMatchObject({
        status: 409,
        response: { code: 'ULTIMO_ADMIN' },
      });
      expect(repo.actualizar).not.toHaveBeenCalled();
      expect(registrar).not.toHaveBeenCalled();
    }
  });

  it('con otro Admin activo sí se puede quitar el rol; cambiar solo el nombre del último Admin también', async () => {
    const dos = armar(registrado({ rol: 'Admin' }), 2);
    await dos.servicio.editar(ADMIN, 'u1', { version: 1, rol: 'Editor' });
    expect(dos.repo.actualizar).toHaveBeenCalledOnce();
    const nombre = armar(registrado({ rol: 'Admin' }), 1);
    await nombre.servicio.editar(ADMIN, 'u1', { version: 1, nombre: 'Otro nombre' });
    expect(nombre.repo.actualizar).toHaveBeenCalledOnce();
  });
});

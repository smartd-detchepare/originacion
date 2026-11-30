import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { USUARIOS_DEMO } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.schema.js';
import { DevTokenHabilitadoGuard } from './dev-token.guard.js';
import { DevTokenService } from './dev-token.service.js';
import type { UsuarioLocal, UsuarioLocalRepository } from './usuario-local.repository.js';
import { LocalTokenVerifier } from './local-token-verifier.js';
import { TokenInvalidoError } from './token-verifier.js';
import { SECRETO_PRUEBA } from './token.testing.js';

const AUDIENCIA = 'api://originacion-mantenedor';

/** Tabla `usuario` simulada: los de demo (activos) más los que se agreguen. */
const tabla = (extra: UsuarioLocal[] = []): Pick<UsuarioLocalRepository, 'buscar'> => {
  const todos: UsuarioLocal[] = [...USUARIOS_DEMO.map((u) => ({ ...u, activo: true })), ...extra];
  return { buscar: (correo) => Promise.resolve(todos.find((u) => u.correo === correo.trim().toLowerCase())) };
};

const servicio = (env: Partial<Env>, usuarios = tabla()): DevTokenService => {
  const valores: Partial<Env> = {
    AUTH_MODE: 'local',
    NODE_ENV: 'development',
    DEV_JWT_SECRET: SECRETO_PRUEBA,
    AZURE_API_AUDIENCE: AUDIENCIA,
    ...env,
  };
  return new DevTokenService(
    { get: (clave: keyof Env) => valores[clave] } as unknown as ConfigService<Env, true>,
    usuarios as UsuarioLocalRepository,
  );
};

describe('DevTokenService', () => {
  it.each([
    ['local', 'development', true],
    ['local', 'test', true],
    ['local', 'production', false],
    ['entra', 'development', false],
    ['entra', 'production', false],
  ] as const)('AUTH_MODE=%s NODE_ENV=%s → habilitado=%s', (AUTH_MODE, NODE_ENV, esperado) => {
    expect(servicio({ AUTH_MODE, NODE_ENV }).habilitado).toBe(esperado);
  });

  it('sin secreto válido queda deshabilitado', () => {
    expect(servicio({ DEV_JWT_SECRET: '' }).habilitado).toBe(false);
  });

  it('en producción el guard responde 404 y el servicio se niega a firmar, aun con AUTH_MODE=local', async () => {
    const produccion = servicio({ NODE_ENV: 'production' });
    expect(() => new DevTokenHabilitadoGuard(produccion).canActivate()).toThrow(NotFoundException);
    await expect(produccion.emitir('pedro.soto@demo.local')).rejects.toThrow(NotFoundException);
  });

  it('emite un token que el verificador local acepta, para cada usuario de demo', async () => {
    const verificador = new LocalTokenVerifier(SECRETO_PRUEBA, AUDIENCIA, tabla());
    for (const demo of USUARIOS_DEMO) {
      const { token } = await servicio({}).emitir(demo.correo.toUpperCase());
      const usuario = await verificador.verificar(token);
      expect(usuario).toMatchObject({ correo: demo.correo, nombre: demo.nombre, rol: demo.rol });
    }
  });

  it('un correo no registrado se rechaza con 400 y el mensaje de la pantalla', async () => {
    const error: unknown = await servicio({})
      .emitir('intruso@bice.cl')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ message: 'Este correo no está registrado' });
  });

  it('un usuario inactivo se rechaza igual que uno no registrado', async () => {
    const inactivo: UsuarioLocal = { correo: 'baja@demo.local', nombre: 'Baja', rol: 'Editor', activo: false };
    const error: unknown = await servicio({}, tabla([inactivo]))
      .emitir('baja@demo.local')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ message: 'Este correo no está registrado' });
  });

  it('nombre y rol salen de la tabla, no de una lista fija', async () => {
    const nuevo: UsuarioLocal = { correo: 'nueva@demo.local', nombre: 'Nueva Persona', rol: 'Lector', activo: true };
    const usuarios = tabla([nuevo]);
    const { token } = await servicio({}, usuarios).emitir('  NUEVA@demo.local ');
    const usuario = await new LocalTokenVerifier(SECRETO_PRUEBA, AUDIENCIA, usuarios).verificar(token);
    expect(usuario).toMatchObject({ correo: nuevo.correo, nombre: 'Nueva Persona', rol: 'Lector' });
  });
});

describe('LocalTokenVerifier: revalida en la tabla en cada request', () => {
  const emitirPara = async (usuarios: Pick<UsuarioLocalRepository, 'buscar'>): Promise<string> =>
    (await servicio({}, usuarios).emitir('pedro.soto@demo.local')).token;

  it('un usuario desactivado o borrado después de emitir el token da token inválido (401)', async () => {
    const token = await emitirPara(tabla());
    const sinFila = new LocalTokenVerifier(SECRETO_PRUEBA, AUDIENCIA, { buscar: () => Promise.resolve(undefined) });
    await expect(sinFila.verificar(token)).rejects.toBeInstanceOf(TokenInvalidoError);
    const inactivo = new LocalTokenVerifier(SECRETO_PRUEBA, AUDIENCIA, {
      buscar: () => Promise.resolve({ correo: 'pedro.soto@demo.local', nombre: 'P', rol: 'Editor', activo: false }),
    });
    await expect(inactivo.verificar(token)).rejects.toBeInstanceOf(TokenInvalidoError);
  });

  it('el rol y el nombre vigentes salen de la tabla, no del token', async () => {
    const token = await emitirPara(tabla()); // el token dice Editor
    const verificador = new LocalTokenVerifier(SECRETO_PRUEBA, AUDIENCIA, {
      buscar: () =>
        Promise.resolve({ correo: 'pedro.soto@demo.local', nombre: 'Pedro Soto Díaz', rol: 'Admin', activo: true }),
    });
    expect(await verificador.verificar(token)).toMatchObject({ nombre: 'Pedro Soto Díaz', rol: 'Admin' });
  });
});

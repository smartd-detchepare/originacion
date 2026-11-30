import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { AuthController } from './auth.controller.js';
import { DevTokenController } from './dev-token.controller.js';
import { DevTokenHabilitadoGuard } from './dev-token.guard.js';
import { DevTokenService } from './dev-token.service.js';
import { EntraTokenVerifier } from './entra-token-verifier.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { LocalTokenVerifier } from './local-token-verifier.js';
import { RolesGuard } from './roles.guard.js';
import { SesionRepository } from './sesion.repository.js';
import { SesionService } from './sesion.service.js';
import { TOKEN_VERIFIER, type TokenVerifier } from './token-verifier.js';
import { UsuarioLocalRepository } from './usuario-local.repository.js';

/** Elige el proveedor de identidad según `AUTH_MODE`. Cambiar de proveedor es agregar otra implementación aquí. */
export function crearTokenVerifier(config: ConfigService<Env, true>, usuarios: UsuarioLocalRepository): TokenVerifier {
  const audiencia = config.get('AZURE_API_AUDIENCE', { infer: true });
  if (config.get('AUTH_MODE', { infer: true }) === 'entra') {
    return new EntraTokenVerifier({ tenantId: config.get('AZURE_TENANT_ID', { infer: true }), audiencia });
  }
  if (config.get('NODE_ENV', { infer: true }) === 'production') {
    throw new Error('AUTH_MODE=local no se permite en producción'); // el esquema del entorno ya lo impide
  }
  return new LocalTokenVerifier(config.get('DEV_JWT_SECRET', { infer: true }), audiencia, usuarios);
}

/** Autenticación y roles. Los guards son globales (`APP_GUARD`): primero `JwtAuthGuard`, luego `RolesGuard`. */
@Module({
  controllers: [AuthController, DevTokenController],
  providers: [
    { provide: TOKEN_VERIFIER, inject: [ConfigService, UsuarioLocalRepository], useFactory: crearTokenVerifier },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    DevTokenService,
    DevTokenHabilitadoGuard,
    UsuarioLocalRepository,
    SesionService,
    SesionRepository,
  ],
  exports: [DevTokenService, DevTokenHabilitadoGuard],
})
export class AuthModule {}

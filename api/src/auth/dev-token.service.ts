import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { USUARIOS_DEMO, type DevTokenRespuesta } from '@originacion/contracts';
import { SignJWT } from 'jose';
import type { Env } from '../config/env.schema.js';
import { ALGORITMO_LOCAL, DURACION_TOKEN_LOCAL, EMISOR_LOCAL, claveLocal } from './local-jwt.js';

/** Emite tokens HS256 para los usuarios de demo. Solo funciona con `AUTH_MODE=local` y fuera de producción. */
@Injectable()
export class DevTokenService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Condición única de existencia de `POST /dev/token` (la usan el guard de la ruta y `emitir`). */
  get habilitado(): boolean {
    return (
      this.config.get('AUTH_MODE', { infer: true }) === 'local' &&
      this.config.get('NODE_ENV', { infer: true }) !== 'production' &&
      this.config.get('DEV_JWT_SECRET', { infer: true }).length >= 16
    );
  }

  async emitir(correo: string): Promise<DevTokenRespuesta> {
    if (!this.habilitado) throw new NotFoundException(); // defensa en profundidad: nunca firma fuera de local
    const normalizado = correo.trim().toLowerCase();
    const usuario = USUARIOS_DEMO.find((u) => u.correo === normalizado);
    if (usuario === undefined) {
      throw new BadRequestException({ code: 'VALIDACION', message: 'Usuario de demo desconocido' });
    }
    const token = await new SignJWT({ preferred_username: usuario.correo, name: usuario.nombre, roles: [usuario.rol] })
      .setProtectedHeader({ alg: ALGORITMO_LOCAL })
      .setSubject(usuario.correo)
      .setIssuer(EMISOR_LOCAL)
      .setAudience(this.config.get('AZURE_API_AUDIENCE', { infer: true }))
      .setIssuedAt()
      .setExpirationTime(DURACION_TOKEN_LOCAL)
      .sign(claveLocal(this.config.get('DEV_JWT_SECRET', { infer: true })));
    return { token };
  }
}

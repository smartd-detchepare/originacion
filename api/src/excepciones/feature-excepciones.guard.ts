import { Injectable, NotFoundException, type CanActivate } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

/**
 * `FEATURE_EXCEPCIONES` apagado (por defecto): los endpoints de excepciones no existen (404), igual que la pantalla
 * en la web. Así la función no queda abierta por la API mientras el negocio no la habilite.
 * Corre después de la autenticación: sin sesión sigue respondiendo 401.
 */
@Injectable()
export class FeatureExcepcionesGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(): boolean {
    if (!this.config.get('FEATURE_EXCEPCIONES', { infer: true })) {
      throw new NotFoundException({ code: 'NO_ENCONTRADO', message: 'No encontrado' });
    }
    return true;
  }
}

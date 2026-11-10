import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

/** Token de inyección de la configuración de Spanner (las pruebas de integración la reemplazan por una base temporal). */
export const SPANNER_CONFIG = Symbol('SPANNER_CONFIG');

export interface SpannerConfig {
  proyecto: string;
  instancia: string;
  base: string;
  /** `host:puerto` del emulador; vacío = Spanner real (credenciales por defecto de GCP). */
  emulador: string;
}

export function spannerConfigDesdeEnv(config: ConfigService<Env, true>): SpannerConfig {
  return {
    proyecto: config.get('GCP_PROJECT', { infer: true }),
    instancia: config.get('SPANNER_INSTANCE', { infer: true }),
    base: config.get('SPANNER_DATABASE', { infer: true }),
    emulador: config.get('SPANNER_EMULATOR_HOST', { infer: true }),
  };
}

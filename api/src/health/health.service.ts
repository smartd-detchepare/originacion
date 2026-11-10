import { Injectable } from '@nestjs/common';
import type { Health } from '@originacion/contracts';
import { HealthRepository } from './health.repository.js';

/** Tiempo máximo que espera `/health` a Spanner antes de declararlo caído. */
const ESPERA_MAX_MS = 3000;

@Injectable()
export class HealthService {
  constructor(private readonly repo: HealthRepository) {}

  /** Nunca lanza: si Spanner falla o no responde a tiempo, devuelve `degradado` y el servidor sigue arriba. */
  async estado(): Promise<Health> {
    let temporizador: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.repo.ping(),
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(() => rechazar(new Error('Spanner no respondió a tiempo')), ESPERA_MAX_MS);
        }),
      ]);
      return { status: 'ok', spanner: 'ok' };
    } catch {
      return { status: 'degradado', spanner: 'error' };
    } finally {
      clearTimeout(temporizador);
    }
  }
}

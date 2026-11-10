import { afterEach, describe, expect, it, vi } from 'vitest';
import { HealthService } from './health.service.js';
import type { HealthRepository } from './health.repository.js';

const servicioCon = (ping: () => Promise<void>) => new HealthService({ ping } as HealthRepository);

describe('HealthService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('responde ok cuando Spanner contesta', async () => {
    expect(await servicioCon(() => Promise.resolve()).estado()).toEqual({ status: 'ok', spanner: 'ok' });
  });

  it('responde degradado (sin lanzar) cuando Spanner falla', async () => {
    const estado = await servicioCon(() => Promise.reject(new Error('sin conexión'))).estado();
    expect(estado).toEqual({ status: 'degradado', spanner: 'error' });
  });

  it('responde degradado cuando Spanner no contesta a tiempo', async () => {
    vi.useFakeTimers();
    const pendiente = servicioCon(() => new Promise<void>(() => undefined)).estado();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pendiente).toEqual({ status: 'degradado', spanner: 'error' });
  });
});

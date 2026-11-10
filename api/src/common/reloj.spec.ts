import { describe, expect, it } from 'vitest';
import { RelojSistema, resolverFakeNow } from './reloj.js';

describe('resolverFakeNow', () => {
  it('solo aplica con NODE_ENV=development', () => {
    const f = '2026-11-10T23:30:00-03:00';
    expect(resolverFakeNow('development', f)?.toISOString()).toBe('2026-11-11T02:30:00.000Z');
    expect(resolverFakeNow('production', f)).toBeNull();
    expect(resolverFakeNow('test', f)).toBeNull();
  });

  it('sin valor o inválido no simula la hora', () => {
    expect(resolverFakeNow('development', undefined)).toBeNull();
    expect(resolverFakeNow('development', '')).toBeNull();
    expect(resolverFakeNow('development', 'no-es-fecha')).toBeNull();
  });
});

describe('RelojSistema', () => {
  it('con hora fija devuelve siempre esa hora (copia)', () => {
    const fijo = new Date('2026-11-10T15:30:00.000Z');
    const reloj = new RelojSistema(fijo);
    expect(reloj.ahora().toISOString()).toBe('2026-11-10T15:30:00.000Z');
    reloj.ahora().setFullYear(2000);
    expect(reloj.ahora().toISOString()).toBe('2026-11-10T15:30:00.000Z');
  });

  it('sin hora fija usa la hora real', () => {
    const antes = Date.now();
    expect(new RelojSistema().ahora().getTime()).toBeGreaterThanOrEqual(antes);
  });
});

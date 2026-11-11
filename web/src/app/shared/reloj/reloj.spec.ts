import { TestBed } from '@angular/core/testing';
import { INTERVALO_RELOJ_MS, Reloj } from './reloj';

describe('Reloj', () => {
  afterEach(() => vi.useRealTimers());

  it('se refresca cada 30 s', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 6, 15, 14, 0, 0) });
    const reloj = TestBed.inject(Reloj);
    expect(reloj.ahora()).toBe(Date.UTC(2026, 6, 15, 14, 0, 0));
    vi.advanceTimersByTime(INTERVALO_RELOJ_MS);
    expect(reloj.ahora()).toBe(Date.UTC(2026, 6, 15, 14, 0, 30));
  });

  it('fijar congela la hora y null la devuelve al reloj real', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 6, 15, 14, 0, 0) });
    const reloj = TestBed.inject(Reloj);
    reloj.fijar(Date.UTC(2026, 0, 1));
    vi.advanceTimersByTime(INTERVALO_RELOJ_MS * 2);
    expect(reloj.ahora()).toBe(Date.UTC(2026, 0, 1));
    reloj.fijar(null);
    expect(reloj.ahora()).toBe(Date.now());
  });
});

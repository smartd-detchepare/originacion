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

  it('sincronizar guarda el desfase con la hora del servidor y lo aplica en cada actualización', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 6, 15, 14, 0, 0) });
    const reloj = TestBed.inject(Reloj);
    reloj.sincronizar('2026-07-15T14:10:00.000Z'); // el servidor va 10 min adelante
    expect(reloj.ahora()).toBe(Date.UTC(2026, 6, 15, 14, 10, 0));
    vi.advanceTimersByTime(INTERVALO_RELOJ_MS);
    expect(reloj.ahora()).toBe(Date.UTC(2026, 6, 15, 14, 10, 30));
    reloj.sincronizar('2026-07-15T13:55:00.000Z'); // un sondeo posterior lo corrige
    vi.advanceTimersByTime(INTERVALO_RELOJ_MS);
    expect(reloj.ahora()).toBe(Date.UTC(2026, 6, 15, 13, 55, 30));
  });

  it('fijar gana sobre el desfase y una hora inválida del servidor se ignora', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 6, 15, 14, 0, 0) });
    const reloj = TestBed.inject(Reloj);
    reloj.fijar(Date.UTC(2026, 0, 1));
    reloj.sincronizar('2026-07-15T14:10:00.000Z');
    expect(reloj.ahora()).toBe(Date.UTC(2026, 0, 1));
    reloj.fijar(null);
    expect(reloj.ahora()).toBe(Date.UTC(2026, 6, 15, 14, 10, 0));
    reloj.sincronizar('no es una fecha');
    expect(reloj.ahora()).toBe(Date.UTC(2026, 6, 15, 14, 10, 0));
  });
});

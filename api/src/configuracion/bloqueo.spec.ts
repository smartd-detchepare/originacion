import { describe, expect, it } from 'vitest';
import { finBloqueoIso } from './bloqueo.js';

describe('finBloqueoIso', () => {
  it('cruza medianoche: 23:30 del 10-nov (verano, -03:00) termina a las 04:00 del 11-nov', () => {
    expect(finBloqueoIso(new Date('2026-11-10T23:30:00-03:00'), 4)).toBe('2026-11-11T04:00:00-03:00');
  });
  it('ya pasada la medianoche: 02:15 termina a las 04:00 del mismo día', () => {
    expect(finBloqueoIso(new Date('2026-11-11T02:15:00-03:00'), 4)).toBe('2026-11-11T04:00:00-03:00');
  });
  it('en invierno el desfase es -04:00', () => {
    expect(finBloqueoIso(new Date('2026-07-10T23:30:00-04:00'), 4)).toBe('2026-07-11T04:00:00-04:00');
  });
  it('el instante resultante es el que dice el texto', () => {
    const iso = finBloqueoIso(new Date('2026-11-10T23:30:00-03:00'), 4);
    expect(new Date(iso).toISOString()).toBe('2026-11-11T07:00:00.000Z');
  });
});

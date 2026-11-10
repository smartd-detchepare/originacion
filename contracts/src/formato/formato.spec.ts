import { describe, expect, it } from 'vitest';
import { fmtDate, fmtTs, hoyISO, rel } from './fechas.js';
import { clp, fmtVal, numeroCl, pad } from './numeros.js';
import { partesEnZona } from './zona.js';

describe('numeros', () => {
  it('pad', () => {
    expect(pad(5)).toBe('05');
    expect(pad(12)).toBe('12');
  });
  it('numeroCl y clp usan punto de miles', () => {
    expect(numeroCl(1234567)).toBe('1.234.567');
    expect(clp(0)).toBe('$0');
    expect(clp(1500000)).toBe('$1.500.000');
    expect(clp(450000)).toBe('$450.000');
  });
  it('fmtVal por formato', () => {
    expect(fmtVal({ fmt: 'clp' }, 450000)).toBe('$450.000');
    expect(fmtVal({ fmt: 'pct' }, 35)).toBe('35%');
    expect(fmtVal({ fmt: 'hour' }, 7)).toBe('07:00');
    expect(fmtVal({ fmt: 'num', unit: 'años' }, 21)).toBe('21 años');
    expect(fmtVal({}, 1200000)).toBe('1.200.000');
  });
});

describe('zona', () => {
  it('partesEnZona', () => {
    expect(partesEnZona(new Date('2026-06-10T12:00:00-04:00'))).toEqual({
      anio: 2026,
      mes: 6,
      dia: 10,
      hora: 12,
      minuto: 0,
      diaSemana: 3,
    });
  });
  it('medianoche es hora 0, no 24', () => {
    expect(partesEnZona(new Date('2026-06-11T00:00:00-04:00')).hora).toBe(0);
  });
  it('acepta epoch y zona explícita', () => {
    const ms = Date.parse('2026-06-10T03:30:00Z');
    expect(partesEnZona(ms).dia).toBe(9);
    expect(partesEnZona(ms, 'UTC').dia).toBe(10);
  });
});

describe('fechas', () => {
  it('hoyISO usa la zona de negocio', () => {
    expect(hoyISO(new Date('2026-06-11T01:00:00Z'))).toBe('2026-06-10');
    expect(hoyISO(new Date('2026-06-11T01:00:00Z'), 'UTC')).toBe('2026-06-11');
  });
  it('fmtDate', () => {
    expect(fmtDate('2026-03-05')).toBe('05-03-2026');
    expect(fmtDate(null)).toBe('—');
    expect(fmtDate('')).toBe('—');
    expect(fmtDate(undefined)).toBe('—');
  });
  it('fmtTs', () => {
    expect(fmtTs(new Date('2026-06-10T09:05:00-04:00'))).toBe('10-06 09:05');
    expect(fmtTs(Date.parse('2026-06-10T09:05:00-04:00'))).toBe('10-06 09:05');
    expect(fmtTs(new Date('2026-01-02T00:00:00-03:00'))).toBe('02-01 00:00');
  });
  it('rel', () => {
    const ahora = new Date('2026-06-10T12:00:00-04:00');
    const hace = (s: number) => new Date(ahora.getTime() - s * 1000);
    expect(rel(hace(0), ahora)).toBe('hace unos segundos');
    expect(rel(hace(59), ahora)).toBe('hace unos segundos');
    expect(rel(hace(60), ahora)).toBe('hace 1 min');
    expect(rel(hace(150), ahora)).toBe('hace 3 min');
    expect(rel(hace(3599), ahora)).toBe('hace 60 min');
    expect(rel(hace(3600), ahora)).toBe('10-06 11:00');
  });
});

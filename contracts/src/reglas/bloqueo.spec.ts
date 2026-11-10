import { describe, expect, it } from 'vitest';
import { hh, lockState, lockStateText, lockText } from './bloqueo.js';

// Junio: Santiago está en UTC-4.
const a = (hora: string, dia = '10') => new Date(`2026-06-${dia}T${hora}:00-04:00`);

describe('hh y lockText', () => {
  it('formatea horas', () => {
    expect(hh(4)).toBe('04:00');
    expect(hh(23)).toBe('23:00');
  });

  it('ventana que cruza medianoche', () => {
    expect(lockText([23, 4])).toBe('23:00 a 04:00 del día siguiente · 5 h');
  });

  it('ventana dentro del mismo día', () => {
    expect(lockText([9, 17])).toBe('09:00 a 17:00 · 8 h');
  });

  it('misma hora: sin bloqueo', () => {
    expect(lockText([5, 5])).toBe('Sin bloqueo (misma hora de inicio y fin)');
  });
});

describe('lockState', () => {
  it('cruza medianoche: bloquea desde el inicio y hasta el fin (fin excluido)', () => {
    const v = [23, 4] as const;
    expect(lockState(v, a('22:59')).locked).toBe(false);
    expect(lockState(v, a('23:00')).locked).toBe(true);
    expect(lockState(v, a('23:59')).locked).toBe(true);
    expect(lockState(v, a('00:00', '11')).locked).toBe(true);
    expect(lockState(v, a('03:59', '11')).locked).toBe(true);
    expect(lockState(v, a('04:00', '11')).locked).toBe(false);
    expect(lockState(v, a('12:00')).locked).toBe(false);
  });

  it('mismo día: inicio incluido, fin excluido', () => {
    const v = [9, 17] as const;
    expect(lockState(v, a('08:59')).locked).toBe(false);
    expect(lockState(v, a('09:00')).locked).toBe(true);
    expect(lockState(v, a('16:59')).locked).toBe(true);
    expect(lockState(v, a('17:00')).locked).toBe(false);
  });

  it('misma hora de inicio y fin: sin bloqueo', () => {
    expect(lockState([5, 5], a('05:00'))).toEqual({ locked: false, a: 5, b: 5, none: true });
    expect(lockState([0, 0], a('12:00')).none).toBe(true);
  });

  it('devuelve la ventana y usa 23-4 por defecto', () => {
    expect(lockState([9, 17], a('10:00'))).toEqual({ locked: true, a: 9, b: 17 });
    expect(lockState(null, a('23:30'))).toEqual({ locked: true, a: 23, b: 4 });
    expect(lockState(undefined, a('12:00'))).toEqual({ locked: false, a: 23, b: 4 });
  });

  it('usa la zona horaria, no la del proceso', () => {
    const instante = new Date('2026-06-10T03:30:00Z'); // 23:30 en Santiago, 03:30 en UTC
    expect(lockState([23, 4], instante).locked).toBe(true);
    expect(lockState([23, 4], instante, 'UTC').locked).toBe(true);
    expect(lockState([9, 17], instante, 'America/Santiago').locked).toBe(false);
    expect(lockState([3, 4], instante, 'UTC').locked).toBe(true);
    expect(lockState([3, 4], instante, 'America/Santiago').locked).toBe(false);
  });

  it('acepta epoch en milisegundos', () => {
    expect(lockState([23, 4], a('23:30').getTime()).locked).toBe(true);
  });

  it('respeta el horario de verano (UTC-3)', () => {
    const enero = new Date('2026-01-15T23:30:00-03:00');
    expect(lockState([23, 4], enero).locked).toBe(true);
    expect(lockState([23, 4], new Date('2026-01-15T22:30:00-03:00')).locked).toBe(false);
  });
});

describe('lockStateText', () => {
  it('bloqueado', () => {
    expect(lockStateText([23, 4], a('23:30'))).toBe('Ahora: bloqueado hasta las 04:00.');
  });
  it('habilitado', () => {
    expect(lockStateText([23, 4], a('12:00'))).toBe('Ahora: edición habilitada. Próximo bloqueo a las 23:00.');
  });
  it('sin bloqueo', () => {
    expect(lockStateText([5, 5], a('12:00'))).toBe('Ahora: edición habilitada (sin horario de bloqueo).');
  });
});

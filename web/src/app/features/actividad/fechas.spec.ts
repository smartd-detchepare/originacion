import { diaMes, diaSemana, fechaEvento, horaEvento, sumarDias } from './fechas';

describe('fechas de la actividad', () => {
  it('sumarDias suma y resta días sin salirse del calendario', () => {
    expect(sumarDias('2026-07-15', -6)).toBe('2026-07-09');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('diaMes y diaSemana', () => {
    expect(diaMes('2026-07-05')).toBe('05-07');
    expect(diaSemana('2026-07-15')).toBe(3);
    expect(diaSemana('2026-07-12')).toBe(0);
  });

  it('fecha y hora del evento van en America/Santiago (23:30 de Chile no pasa al día siguiente)', () => {
    const ms = Date.parse('2026-07-16T03:30:05.000Z'); // 23:30:05 del 15-07 en Chile (UTC-4)
    expect(fechaEvento(ms)).toBe('15-07-2026');
    expect(horaEvento(ms)).toBe('23:30:05');
  });
});

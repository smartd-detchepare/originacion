import { describe, expect, it } from 'vitest';
import { DIAS_MAX_DETENCION, execInfo, fechaMaxDetencion, nextMonthly, procesoActivo } from './ejecucion.js';

// Junio 2026 (Santiago UTC-4): mié 10, vie 12, sáb 13, dom 14, vie 19 (mensual), sáb 20.
const en = (dia: string, hora = '12:00', mes = '06') => new Date(`2026-${mes}-${dia}T${hora}:00-04:00`);
const activo = { activo: true, hasta: null };

describe('procesoActivo', () => {
  it('activo', () => {
    expect(procesoActivo(activo, en('10'))).toBe(true);
  });
  it('detenido indefinidamente', () => {
    expect(procesoActivo({ activo: false, hasta: null }, en('10'))).toBe(false);
  });
  it('detenido hasta una fecha futura o de hoy', () => {
    expect(procesoActivo({ activo: false, hasta: '2026-06-11' }, en('10'))).toBe(false);
    expect(procesoActivo({ activo: false, hasta: '2026-06-10' }, en('10'))).toBe(false);
  });
  it('se reactiva solo cuando la fecha ya pasó', () => {
    expect(procesoActivo({ activo: false, hasta: '2026-06-09' }, en('10'))).toBe(true);
  });
  it('la fecha de hoy es la de Santiago', () => {
    const instante = new Date('2026-06-11T01:00:00Z'); // 21:00 del 10 en Santiago
    expect(procesoActivo({ activo: false, hasta: '2026-06-10' }, instante)).toBe(false);
  });
});

describe('nextMonthly', () => {
  it('desde un día de semana', () => {
    expect(nextMonthly(en('10'))).toBe('vie 19-06');
  });
  it('incluye hoy si es el viernes mensual', () => {
    expect(nextMonthly(en('19'))).toBe('vie 19-06');
  });
  it('pasa al mes siguiente', () => {
    expect(nextMonthly(en('20'))).toBe('vie 24-07');
  });
  it('cruza fin de año', () => {
    expect(nextMonthly(new Date('2026-12-28T12:00:00-03:00'))).toBe('vie 22-01');
  });
  it('usa la fecha de la zona', () => {
    const instante = new Date('2026-06-20T02:00:00Z'); // 22:00 del vie 19 en Santiago
    expect(nextMonthly(instante)).toBe('vie 19-06');
  });
});

describe('execInfo', () => {
  it('día hábil: diaria solo clientes', () => {
    expect(execInfo(activo, null, en('10'))).toEqual({
      label: 'Novedades clientes',
      state: 'ok',
      detail: 'Diaria · solo clientes',
      foot: 'Próxima mensual: vie 19-06',
    });
  });

  it('viernes fuera de la ventana 18-24 es diaria', () => {
    expect(execInfo(activo, null, en('12')).label).toBe('Novedades clientes');
  });

  it('mensual: viernes entre el 18 y el 24', () => {
    expect(execInfo(activo, null, en('19'))).toEqual({
      label: 'Novedades todos',
      state: 'ok',
      detail: 'Mensual · todos los RUT (CMF)',
      foot: 'Ejecución mensual hoy',
    });
  });

  it('mensual: bordes 18 y 24', () => {
    // 2026-09-18 y 2026-12-18 son viernes; 2026-05-22 también. Se verifica el borde 24 con el 24-07.
    expect(execInfo(activo, null, new Date('2026-07-24T12:00:00-04:00')).label).toBe('Novedades todos');
    expect(execInfo(activo, null, new Date('2026-09-18T12:00:00-04:00')).label).toBe('Novedades todos');
    expect(execInfo(activo, null, new Date('2026-07-17T12:00:00-04:00')).label).toBe('Novedades clientes');
    expect(execInfo(activo, null, new Date('2026-07-31T12:00:00-04:00')).label).toBe('Novedades clientes');
  });

  it('fin de semana: sin ejecución', () => {
    const esperado = (foot: string) => ({
      label: 'Sin ejecución',
      state: 'idle',
      detail: 'Solo de lunes a viernes',
      foot,
    });
    expect(execInfo(activo, null, en('13'))).toEqual(esperado('Próxima mensual: vie 19-06'));
    expect(execInfo(activo, null, en('14'))).toEqual(esperado('Próxima mensual: vie 19-06'));
  });

  it('FULL vigente agrega el sufijo, hoy incluido', () => {
    expect(execInfo(activo, '2026-06-10', en('10')).label).toBe('Novedades clientes · FULL');
    expect(execInfo(activo, '2026-06-30', en('10')).label).toBe('Novedades clientes · FULL');
    expect(execInfo(activo, '2026-06-19', en('19')).label).toBe('Novedades todos · FULL');
  });

  it('FULL vencido o ausente no agrega el sufijo', () => {
    expect(execInfo(activo, '2026-06-09', en('10')).label).toBe('Novedades clientes');
    expect(execInfo(activo, null, en('10')).label).toBe('Novedades clientes');
    expect(execInfo(activo, undefined, en('10')).label).toBe('Novedades clientes');
  });

  it('FULL no aplica en fin de semana', () => {
    expect(execInfo(activo, '2026-06-30', en('13')).label).toBe('Sin ejecución');
  });

  it('detenida con fecha', () => {
    expect(execInfo({ activo: false, hasta: '2026-06-15' }, null, en('10'))).toEqual({
      label: 'Detenida',
      state: 'stop',
      detail: 'Hasta el 15-06-2026 (risk-start)',
      foot: 'Sin nuevas ofertas ni actualización del tablón',
    });
  });

  it('detenida indefinidamente', () => {
    expect(execInfo({ activo: false, hasta: null }, null, en('13'))).toEqual({
      label: 'Detenida',
      state: 'stop',
      detail: 'Indefinidamente (hasta reactivarlo)',
      foot: 'Sin nuevas ofertas ni actualización del tablón',
    });
  });

  it('detención vencida: vuelve a ejecutar', () => {
    expect(execInfo({ activo: false, hasta: '2026-06-01' }, null, en('10')).state).toBe('ok');
  });

  it('el día de la semana se calcula en la zona de negocio', () => {
    const viernes2330 = new Date('2026-06-13T03:30:00Z'); // vie 12 a las 23:30 en Santiago, sáb en UTC
    expect(execInfo(activo, null, viernes2330).state).toBe('ok');
    expect(execInfo(activo, null, viernes2330, 'UTC').state).toBe('idle');
  });
});

describe('fechaMaxDetencion', () => {
  it('es hoy + 7 días', () => {
    expect(DIAS_MAX_DETENCION).toBe(7);
    expect(fechaMaxDetencion('2026-06-10')).toBe('2026-06-17');
  });
  it('cruza fin de mes y de año', () => {
    expect(fechaMaxDetencion('2026-06-28')).toBe('2026-07-05');
    expect(fechaMaxDetencion('2026-12-28')).toBe('2027-01-04');
  });
});

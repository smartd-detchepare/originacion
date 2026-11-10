import { describe, expect, it } from 'vitest';
import { generarDatosDemo } from './demo.ts';

const REFERENCIA = '2026-11-10';
const esDiaHabil = (fecha: string): boolean => {
  const dow = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return dow >= 1 && dow <= 5;
};

describe('datos de demo (monDemoData portado)', () => {
  it('con la misma semilla y fecha de referencia produce los mismos datos', () => {
    expect(generarDatosDemo(REFERENCIA)).toEqual(generarDatosDemo(REFERENCIA));
  });

  it('cambiar la fecha de referencia desplaza las marcas de tiempo', () => {
    const otra = generarDatosDemo('2026-11-11');
    expect(otra.ejecuciones[0]?.inicio.getTime()).not.toBe(
      generarDatosDemo(REFERENCIA).ejecuciones[0]?.inicio.getTime(),
    );
  });

  it('tiene 4 usuarios de demo con correo @demo.local', () => {
    const datos = generarDatosDemo(REFERENCIA);
    expect(datos.usuarios).toHaveLength(4);
    expect(datos.usuarios.every((u) => u.correo.endsWith('@demo.local'))).toBe(true);
  });

  it('tiene 3 excepciones por RUT', () => {
    expect(generarDatosDemo(REFERENCIA).excepciones).toHaveLength(3);
  });

  it('genera sesiones solo en días hábiles dentro de los 180 días previos', () => {
    const { sesiones } = generarDatosDemo(REFERENCIA);
    const dias = new Set(sesiones.map((s) => s.inicio.toISOString().slice(0, 10)));
    expect(sesiones.length).toBeGreaterThan(0);
    for (const dia of dias) {
      expect(esDiaHabil(dia)).toBe(true);
    }
    const inicioVentana = Date.parse(`${REFERENCIA}T00:00:00Z`) - 181 * 86_400_000;
    expect(sesiones.every((s) => s.inicio.getTime() >= inicioVentana)).toBe(true);
    expect(dias.size).toBeGreaterThan(100);
  });

  it('genera una ejecución por día hábil, con cerca de 90 % correctas', () => {
    const { ejecuciones } = generarDatosDemo(REFERENCIA);
    expect(ejecuciones.every((e) => esDiaHabil(e.fecha))).toBe(true);
    expect(new Set(ejecuciones.map((e) => e.fecha)).size).toBe(ejecuciones.length);
    const correctas = ejecuciones.filter((e) => e.resultado === 'ok').length / ejecuciones.length;
    expect(correctas).toBeGreaterThan(0.75);
    expect(correctas).toBeLessThan(1);
  });

  it('cada lote de cambios tiene exactamente una auditoría', () => {
    const { lotes, auditorias } = generarDatosDemo(REFERENCIA);
    expect(auditorias.map((a) => a.lote_id).sort()).toEqual(lotes.map((l) => l.id).sort());
  });
});

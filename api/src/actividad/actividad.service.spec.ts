import { describe, expect, it, vi } from 'vitest';
import type { ActividadRepository, FilaAgregado, FilaEjecucion } from './actividad.repository.js';
import { ActividadService, diasEntre, sumarDias, variacionPct } from './actividad.service.js';

const agg = (f: Partial<FilaAgregado> & Pick<FilaAgregado, 'tipo' | 'dia'>): FilaAgregado => ({
  usuario: null,
  usuarioNombre: null,
  seccion: null,
  resultado: null,
  n: 1,
  ...f,
});

function servicio(agregados: FilaAgregado[], ejecuciones: FilaEjecucion[] = [], nombres: string[] = []) {
  const repo = {
    agregados: vi.fn().mockResolvedValue(agregados),
    ejecuciones: vi.fn().mockResolvedValue(ejecuciones),
    nombresUsuarios: vi.fn().mockResolvedValue(nombres),
  };
  return { repo, service: new ActividadService(repo as unknown as ActividadRepository) };
}

describe('variacionPct', () => {
  it('porcentaje con un decimal', () => {
    expect(variacionPct(8, 4)).toBe(100);
    expect(variacionPct(1, 3)).toBe(-66.7);
    expect(variacionPct(0, 5)).toBe(-100);
    expect(variacionPct(7, 7)).toBe(0);
  });
  it('sin período anterior: 0 si ambos son 0, null si el valor es positivo (nunca NaN/Infinity)', () => {
    expect(variacionPct(0, 0)).toBe(0);
    expect(variacionPct(3, 0)).toBeNull();
  });
});

describe('fechas sin cambio de hora', () => {
  it('suma días sobre fechas ISO, también a través del cambio de hora de Chile y de fin de año', () => {
    expect(sumarDias('2026-09-01', -7)).toBe('2026-08-25');
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-04-04', 1)).toBe('2026-04-05');
    expect(diasEntre('2026-09-04', '2026-09-07')).toEqual(['2026-09-04', '2026-09-05', '2026-09-06', '2026-09-07']);
    expect(diasEntre('2026-04-03', '2026-04-06')).toHaveLength(4);
  });
});

describe('ActividadService.resumen', () => {
  it('consulta el período anterior de igual largo en una sola pasada y reparte por día', async () => {
    const { repo, service } = servicio([
      agg({ tipo: 'cambio', dia: '2026-09-02', usuario: 'a', usuarioNombre: 'A', seccion: 'novedades', n: 2 }),
      agg({ tipo: 'conflicto', dia: '2026-09-02', usuario: 'b', usuarioNombre: 'B', seccion: 'parametros' }),
      agg({ tipo: 'cambio', dia: '2026-08-31', usuario: 'b', usuarioNombre: 'B', seccion: 'parametros' }),
      agg({ tipo: 'ejecucion', dia: '2026-09-02', resultado: 'detenida' }),
    ]);
    const r = await service.resumen({ desde: '2026-09-01', hasta: '2026-09-03' });
    expect(repo.agregados).toHaveBeenCalledWith('2026-08-29', '2026-09-03');
    expect(repo.ejecuciones).toHaveBeenCalledWith('2026-09-01', '2026-09-03');
    expect([r.dias, r.anteriorDesde, r.anteriorHasta]).toEqual([3, '2026-08-29', '2026-08-31']);
    expect(r.kpis.cambios).toEqual({ valor: 3, anterior: 1, variacionPct: 200 });
    expect(r.kpis.analistas).toEqual({ valor: 2, anterior: 1, variacionPct: 100 });
    expect(r.kpis.conflictos).toEqual({ valor: 1, anterior: 0, variacionPct: null });
    expect(r.kpis.ejecucionesNoEjecutadas.valor).toBe(1);
    expect(r.series.cambiosPorDia).toEqual([
      { fecha: '2026-09-01', cantidad: 0 },
      { fecha: '2026-09-02', cantidad: 3 },
      { fecha: '2026-09-03', cantidad: 0 },
    ]);
    expect(r.series.porUsuario.map((u) => [u.usuario, u.cantidad])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });

  it('sin filas: ceros, días completos y secciones fijas', async () => {
    const { service } = servicio([]);
    const r = await service.resumen({ desde: '2026-04-03', hasta: '2026-04-06' }); // cruza el fin del horario de verano
    expect(r.series.cambiosPorDia.map((d) => d.fecha)).toEqual([
      '2026-04-03',
      '2026-04-04',
      '2026-04-05',
      '2026-04-06',
    ]);
    expect(r.series.cambiosPorDia.every((d) => d.cantidad === 0)).toBe(true);
    expect(r.kpis.cambios).toEqual({ valor: 0, anterior: 0, variacionPct: 0 });
    expect(r.series.porSeccion.map((s) => s.cantidad)).toEqual([0, 0, 0]);
    expect(r.series.porUsuario).toEqual([]);
  });

  it('un mismo usuario con varias filas (cambio de nombre) se junta y conserva el nombre más reciente', async () => {
    const { service } = servicio([
      agg({ tipo: 'cambio', dia: '2026-09-03', usuario: 'a', usuarioNombre: 'Ana Nueva', seccion: 'novedades' }),
      agg({ tipo: 'cambio', dia: '2026-09-01', usuario: 'a', usuarioNombre: 'Ana Vieja', seccion: 'novedades' }),
    ]);
    const r = await service.resumen({ desde: '2026-09-01', hasta: '2026-09-03' });
    expect(r.series.porUsuario).toEqual([{ usuario: 'a', usuarioNombre: 'Ana Nueva', cantidad: 2 }]);
    expect(r.kpis.analistas.valor).toBe(1);
  });

  it('usuarios: ordenados en español, sin duplicados y sin «Sistema»', async () => {
    const { service } = servicio(
      [],
      [],
      ['Pedro Soto', 'Sistema', 'Ana Rojas', 'Álvaro Díaz', 'Pedro Soto', 'Carla Muñoz'],
    );
    const r = await service.resumen({ desde: '2026-09-01', hasta: '2026-09-03' });
    expect(r.usuarios).toEqual(['Álvaro Díaz', 'Ana Rojas', 'Carla Muñoz', 'Pedro Soto']);
  });

  it('usuarios: lista vacía si no hay nadie', async () => {
    const { service } = servicio([]);
    const r = await service.resumen({ desde: '2026-09-01', hasta: '2026-09-03' });
    expect(r.usuarios).toEqual([]);
  });
});

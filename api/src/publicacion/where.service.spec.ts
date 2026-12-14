import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { ROLES_PERMITIDOS } from '../auth/decoradores.js';
import type { Reloj } from '../common/reloj.js';
import type { SpannerService } from '../spanner/index.js';
import { PublicacionController } from './publicacion.controller.js';
import type { FiltroSqlGuardado, PublicacionRepository } from './publicacion.repository.js';
import type { PublicacionService } from './publicacion.service.js';
import { WhereService } from './where.service.js';

const AHORA = new Date('2026-11-10T15:30:00.000Z');

function crear(habilitada: boolean, guardado: FiltroSqlGuardado | null = null) {
  const leerParaWhere = vi.fn(() =>
    Promise.resolve({
      reglas: [
        {
          regla_id: 'r_renta_min',
          version: 1,
          nombre: 'Renta mínima',
          descripcion: null,
          tipo_regla: 'CONDICIONES',
          aplica_a: 'PROSPECTO',
          motivo_exclusion: 'Renta baja',
          efecto_oferta: 'DAR_DE_BAJA',
          condicion_id: 1,
          nombre_tabla: 'COMERCIAL',
          nombre_columna: 'RENTA_FINAL',
          tipo_dato: 'NUMERIC',
          operador: '>=',
          valor_corte: '2300000',
          valor_corte_hasta: null,
          nulo_cumple: false,
        },
      ],
      novedades: [
        {
          nombre_tabla: 'ESTRATEGIA',
          nombre_columna: 'ESTADO',
          tipo_dato: 'STRING',
          tipo_novedad: 'LITERAL',
          monto_minimo: null,
          meses_minimos: null,
        },
      ],
      excepciones: [],
      parametros: {},
      control: null,
    }),
  );
  const leerUltimoFiltroSql = vi.fn(() => Promise.resolve(guardado));
  const leerEnSnapshot = vi.fn((fn: (l: never) => Promise<unknown>) => fn({} as never));
  const servicio = new WhereService(
    { leerEnSnapshot } as unknown as SpannerService,
    { leerParaWhere, leerUltimoFiltroSql } as unknown as PublicacionRepository,
    { habilitada } as unknown as PublicacionService,
    { ahora: () => AHORA } as unknown as Reloj,
  );
  return { servicio, leerParaWhere, leerUltimoFiltroSql, leerEnSnapshot };
}

describe('WhereService', () => {
  it('devuelve exactamente el último texto guardado, con su fecha y hora de generación en Santiago', async () => {
    const { servicio, leerParaWhere } = crear(true, {
      generado_en: '2026-11-11T02:30:00Z', // 23:30 del 10-nov en Santiago
      sql_where: '-- texto guardado\nWHERE\n  TRUE\n',
      avisos: ['un aviso'],
      generado_por: 'pedro.soto@demo.local',
      estado: true,
    });
    expect(await servicio.obtener()).toEqual({
      fecha: '2026-11-10',
      generado_en: '2026-11-11T02:30:00Z',
      sql: '-- texto guardado\nWHERE\n  TRUE\n',
      avisos: ['un aviso'],
    });
    expect(leerParaWhere).not.toHaveBeenCalled();
  });

  it('con la tabla vacía arma el WHERE al vuelo con lo publicado (excepciones con fecha, sin novedades)', async () => {
    const { servicio, leerParaWhere } = crear(true);
    const r = await servicio.obtener();
    expect(r.fecha).toBe('2026-11-10');
    expect(r.generado_en).toBeNull();
    expect(leerParaWhere).toHaveBeenCalledWith(expect.anything(), '2026-11-10');
    expect(r.sql).toContain('WHERE');
    expect(r.sql).toContain('COMERCIAL.RENTA_FINAL >= 2300000');
    expect(r.sql).toContain('última configuración guardada');
    expect(r.sql).not.toContain('Novedades');
  });

  it('con la publicación deshabilitada responde un aviso y no consulta', async () => {
    const { servicio, leerEnSnapshot } = crear(false);
    expect(await servicio.obtener()).toEqual({
      fecha: '2026-11-10',
      generado_en: null,
      sql: '',
      avisos: ['La publicación está deshabilitada en este ambiente: no hay configuración publicada.'],
    });
    expect(leerEnSnapshot).not.toHaveBeenCalled();
  });
});

describe('PublicacionController GET where', () => {
  it('queda reservado al Admin (Lector y Editor reciben 403 por el guard de roles)', () => {
    const roles = new Reflector().get<string[]>(ROLES_PERMITIDOS, PublicacionController.prototype.whereTablones);
    expect(roles).toEqual(['Admin']);
  });
});

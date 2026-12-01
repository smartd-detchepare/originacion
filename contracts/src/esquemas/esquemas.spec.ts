import { describe, expect, it } from 'vitest';
import {
  ActividadFiltrosSchema,
  BloqueoRespuestaSchema,
  CambioItemSchema,
  ClaimsSchema,
  ConfigRuntimeSchema,
  ConfiguracionRespuestaSchema,
  ConflictoExcepcionesRespuestaSchema,
  ConflictoRespuestaSchema,
  DevTokenRequestSchema,
  diasDelRango,
  EventoSchema,
  ExcepcionesQuerySchema,
  GuardarCambiosRespuestaSchema,
  GuardarCambiosSchema,
  GuardarExcepcionesSchema,
  ResumenQuerySchema,
  ResumenRespuestaSchema,
  RolSchema,
  RutSchema,
  RutValidoSchema,
  SyncQuerySchema,
  UsuarioSchema,
  ValidacionRespuestaSchema,
} from '../index.js';

const en = '2026-11-10T12:00:00Z';
const servidor = { data: { on: true, value: 5 }, version: 7, por: 'ana@demo.local', porNombre: 'Ana Rojas', en };
const item = {
  id: 'r_renta_min',
  seccion: 'restricciones',
  grupo: 'renta',
  nombre: 'Renta mínima',
  codigos: ['RENTA'],
  tipo: 'slider',
  definicion: { fmt: 'clp', min: 0, max: 10, step: 1 },
  data: { on: true, value: 5 },
  orden: 0,
  version: 2,
  por: 'ana@demo.local',
  porNombre: 'Ana Rojas',
  en,
};
const uuid = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('cambios', () => {
  const cambio = { id: 'r_renta_min', version: 2, data: { on: true, value: 6 } };

  it('CambioItem acepta uno válido y rechaza versión 0, id vacío y data sin forma', () => {
    expect(CambioItemSchema.safeParse(cambio).success).toBe(true);
    expect(CambioItemSchema.safeParse({ ...cambio, version: 0 }).success).toBe(false);
    expect(CambioItemSchema.safeParse({ ...cambio, id: '' }).success).toBe(false);
    expect(CambioItemSchema.safeParse({ ...cambio, data: { value: 'x' } }).success).toBe(false);
  });

  it('GuardarCambios acepta el lote, recorta el comentario y rechaza lote vacío o > 200', () => {
    const ok = GuardarCambiosSchema.parse({
      comentario: '  ajuste  ',
      cambios: [{ ...cambio, sobrescribe: 'Ana v7' }],
    });
    expect(ok.comentario).toBe('ajuste');
    expect(GuardarCambiosSchema.safeParse({ cambios: [] }).success).toBe(false);
    expect(GuardarCambiosSchema.safeParse({ cambios: Array(201).fill(cambio) }).success).toBe(false);
    expect(GuardarCambiosSchema.safeParse({ comentario: 'x'.repeat(501), cambios: [cambio] }).success).toBe(false);
  });

  it('respuesta 200', () => {
    expect(GuardarCambiosRespuestaSchema.safeParse({ items: [item], configVersion: 10, loteId: uuid }).success).toBe(
      true,
    );
    expect(GuardarCambiosRespuestaSchema.safeParse({ items: [item], configVersion: 10, loteId: 'no' }).success).toBe(
      false,
    );
  });

  it('409 conflicto', () => {
    const ok = { code: 'CONFLICTO', conflictos: [{ id: 'r_renta_min', servidor }] };
    expect(ConflictoRespuestaSchema.safeParse(ok).success).toBe(true);
    expect(ConflictoRespuestaSchema.safeParse({ ...ok, conflictos: [] }).success).toBe(false);
    expect(ConflictoRespuestaSchema.safeParse({ ...ok, code: 'OTRO' }).success).toBe(false);
  });

  it('423 bloqueo', () => {
    const ok = { code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-11-11T04:00:00-03:00' };
    expect(BloqueoRespuestaSchema.safeParse(ok).success).toBe(true);
    expect(BloqueoRespuestaSchema.safeParse({ ...ok, desde: 24 }).success).toBe(false);
  });

  it('400 validación', () => {
    const ok = { code: 'VALIDACION', errores: [{ ruta: 'cambios.0.data.value', mensaje: 'Fuera de rango' }] };
    expect(ValidacionRespuestaSchema.safeParse(ok).success).toBe(true);
    expect(ValidacionRespuestaSchema.safeParse({ code: 'VALIDACION', errores: [{ ruta: 'a' }] }).success).toBe(false);
  });
});

describe('configuracion', () => {
  it('respuesta de GET /configuracion', () => {
    expect(ConfiguracionRespuestaSchema.safeParse({ items: [item], configVersion: 4, ahora: en }).success).toBe(true);
    expect(
      ConfiguracionRespuestaSchema.safeParse({ items: [{ ...item, tipo: 'x' }], configVersion: 4, ahora: en }).success,
    ).toBe(false);
  });

  it('query de sync convierte texto a número y rechaza negativos', () => {
    expect(SyncQuerySchema.parse({ desde: '12' })).toEqual({ desde: 12 });
    expect(SyncQuerySchema.safeParse({ desde: '-1' }).success).toBe(false);
    expect(SyncQuerySchema.safeParse({}).success).toBe(false);
  });

  it('config de runtime', () => {
    const ok = {
      authMode: 'local',
      clientId: '',
      tenantId: '',
      scope: '',
      features: { variables: false },
      pollMs: 15000,
    };
    expect(ConfigRuntimeSchema.safeParse(ok).success).toBe(true);
    expect(ConfigRuntimeSchema.safeParse({ ...ok, authMode: 'otro' }).success).toBe(false);
  });
});

describe('excepciones', () => {
  it('RutSchema acepta el normalizado y rechaza otros formatos', () => {
    expect(RutSchema.safeParse('12345678-K').success).toBe(true);
    expect(RutSchema.safeParse('9876543-2').success).toBe(true);
    expect(RutSchema.safeParse('12.345.678-K').success).toBe(false);
    expect(RutSchema.safeParse('12345678k').success).toBe(false);
  });

  it('query aplica valores por defecto y límites', () => {
    expect(ExcepcionesQuerySchema.parse({})).toEqual({ pagina: 1, tamano: 25 });
    expect(ExcepcionesQuerySchema.safeParse({ tipo: 'SIEMPRE', pagina: '2', tamano: '50' }).success).toBe(true);
    expect(ExcepcionesQuerySchema.safeParse({ tipo: 'TALVEZ' }).success).toBe(false);
    expect(ExcepcionesQuerySchema.safeParse({ tamano: '1000' }).success).toBe(false);
  });

  it('GuardarExcepciones acepta agregar/editar/quitar y rechaza lote vacío o datos inválidos', () => {
    const ok = {
      agregar: [{ rut: '12345678-5', tipo: 'SIEMPRE', motivo: 'Cliente VIP', vigenteHasta: '2027-01-31' }],
      editar: [{ rut: '9876543-3', tipo: 'NUNCA', motivo: 'Fraude', version: 2 }],
      quitar: [{ rut: '11111111-1', version: 1 }],
    };
    const parsed = GuardarExcepcionesSchema.parse(ok);
    expect(parsed.editar[0]?.vigenteHasta).toBeNull();
    expect(GuardarExcepcionesSchema.safeParse({}).success).toBe(false);
    expect(GuardarExcepcionesSchema.safeParse({ agregar: [{ ...ok.agregar[0], motivo: ' ' }] }).success).toBe(false);
    expect(GuardarExcepcionesSchema.safeParse({ quitar: [{ rut: '11111111-1' }] }).success).toBe(false);
    expect(
      GuardarExcepcionesSchema.safeParse({ agregar: [{ ...ok.agregar[0], vigenteHasta: '31-01-2027' }] }).success,
    ).toBe(false);
  });

  it('RutValidoSchema exige el dígito verificador correcto y no repite el valor en el mensaje', () => {
    expect(RutValidoSchema.safeParse('12345678-5').success).toBe(true);
    expect(RutValidoSchema.safeParse('1000005-K').success).toBe(true);
    for (const malo of ['12345678-K', '12345678-4', '12.345.678-5']) {
      const r = RutValidoSchema.safeParse(malo);
      expect(r.success).toBe(false);
      expect(JSON.stringify(r.error?.issues)).not.toContain(malo);
    }
    // Agregar, editar y quitar rechazan un RUT con dígito verificador incorrecto.
    expect(
      GuardarExcepcionesSchema.safeParse({ agregar: [{ rut: '12345678-K', tipo: 'SIEMPRE', motivo: 'x' }] }).success,
    ).toBe(false);
    expect(
      GuardarExcepcionesSchema.safeParse({ editar: [{ rut: '12345678-K', tipo: 'SIEMPRE', motivo: 'x', version: 1 }] })
        .success,
    ).toBe(false);
    expect(GuardarExcepcionesSchema.safeParse({ quitar: [{ rut: '12345678-K', version: 1 }] }).success).toBe(false);
  });

  it('409: cada conflicto se identifica por operación e índice, sin RUT', () => {
    const ok = { code: 'CONFLICTO', conflictos: [{ operacion: 'agregar', indice: 0, servidor: null }] };
    expect(ConflictoExcepcionesRespuestaSchema.safeParse(ok).success).toBe(true);
    expect(
      ConflictoExcepcionesRespuestaSchema.safeParse({ ...ok, conflictos: [{ operacion: 'borrar', indice: 0 }] })
        .success,
    ).toBe(false);
    expect(ConflictoExcepcionesRespuestaSchema.safeParse({ ...ok, conflictos: [] }).success).toBe(false);
  });
});

describe('actividad', () => {
  it('filtros: valores por defecto, fechas y tipo', () => {
    expect(ActividadFiltrosSchema.parse({})).toEqual({ pagina: 1, tamano: 25 });
    expect(
      ActividadFiltrosSchema.safeParse({
        desde: '2026-10-01',
        hasta: '2026-10-31',
        tipo: 'cambio',
        seccion: 'excepciones',
      }).success,
    ).toBe(true);
    expect(ActividadFiltrosSchema.safeParse({ desde: 'ayer' }).success).toBe(false);
    expect(ActividadFiltrosSchema.safeParse({ tipo: 'otro' }).success).toBe(false);
    expect(ActividadFiltrosSchema.safeParse({ desde: '2026-11-02', hasta: '2026-11-01' }).success).toBe(false);
    expect(ActividadFiltrosSchema.safeParse({ desde: '2026-11-01', hasta: '2026-11-01' }).success).toBe(true);
  });

  it('evento', () => {
    const ok = {
      id: 'a1',
      tipo: 'cambio',
      en,
      usuario: 'ana@demo.local',
      usuarioNombre: 'Ana Rojas',
      seccion: 'restricciones',
      entidadId: 'r_renta_min',
      nombre: 'Renta mínima',
      accion: 'editar',
      version: 3,
      loteId: uuid,
      comentario: null,
      sobrescribio: null,
      detalle: null,
    };
    expect(EventoSchema.safeParse(ok).success).toBe(true);
    expect(EventoSchema.safeParse({ ...ok, tipo: 'otro' }).success).toBe(false);
    expect(EventoSchema.safeParse({ ...ok, en: 'ayer' }).success).toBe(false);
  });

  it('resumen', () => {
    const kpi = { valor: 12, anterior: 10, variacionPct: 20 };
    const ok = {
      desde: '2026-10-01',
      hasta: '2026-10-31',
      dias: 31,
      anteriorDesde: '2026-08-31',
      anteriorHasta: '2026-09-30',
      kpis: {
        cambios: kpi,
        ejecucionesCorrectas: kpi,
        ejecucionesConError: { valor: 0, anterior: 0, variacionPct: 0 },
        ejecucionesNoEjecutadas: { valor: 3, anterior: 0, variacionPct: null },
        analistas: kpi,
        conflictos: kpi,
      },
      usuarios: ['Ana Rojas', 'Luis Pérez'],
      series: {
        cambiosPorDia: [{ fecha: '2026-10-01', cantidad: 2 }],
        ejecucionesPorDia: [
          { fecha: '2026-10-01', resultado: 'ok', detalle: 'Novedades clientes' },
          { fecha: '2026-10-02', resultado: null, detalle: null },
        ],
        porUsuario: [{ usuario: 'ana@demo.local', usuarioNombre: 'Ana Rojas', cantidad: 4 }],
        porSeccion: [{ seccion: 'novedades', cantidad: 3 }],
      },
    };
    expect(ResumenRespuestaSchema.safeParse(ok).success).toBe(true);
    expect(ResumenRespuestaSchema.safeParse({ ...ok, usuarios: undefined }).success).toBe(false);
    expect(
      ResumenRespuestaSchema.safeParse({
        ...ok,
        series: { ...ok.series, ejecucionesPorDia: [{ fecha: '2026-10-01', resultado: 'fallo', detalle: null }] },
      }).success,
    ).toBe(false);
    expect(
      ResumenRespuestaSchema.safeParse({ ...ok, kpis: { ...ok.kpis, cambios: { ...kpi, valor: -1 } } }).success,
    ).toBe(false);
  });

  it('resumen: consulta (desde <= hasta, máximo 366 días) y días del rango', () => {
    expect(ResumenQuerySchema.safeParse({ desde: '2026-10-01', hasta: '2026-10-01' }).success).toBe(true);
    expect(ResumenQuerySchema.safeParse({ desde: '2026-10-02', hasta: '2026-10-01' }).success).toBe(false);
    expect(ResumenQuerySchema.safeParse({ desde: '2026-10-01' }).success).toBe(false);
    expect(ResumenQuerySchema.safeParse({ desde: '2026-10-01', hasta: '2026-13-01' }).success).toBe(false);
    expect(ResumenQuerySchema.safeParse({ desde: '2025-11-10', hasta: '2026-11-10' }).success).toBe(true); // 366 días
    expect(ResumenQuerySchema.safeParse({ desde: '2025-11-09', hasta: '2026-11-10' }).success).toBe(false); // 367 días
    expect(diasDelRango('2026-10-01', '2026-10-01')).toBe(1);
    expect(diasDelRango('2026-09-01', '2026-09-30')).toBe(30);
    expect(diasDelRango('2026-04-01', '2026-04-10')).toBe(10); // cruza el cambio de hora de Chile
  });
});

describe('auth', () => {
  it('rol', () => {
    for (const r of ['Admin', 'Editor', 'Lector']) expect(RolSchema.safeParse(r).success).toBe(true);
    expect(RolSchema.safeParse('Superusuario').success).toBe(false);
  });

  it('usuario', () => {
    const ok = { correo: 'ana@demo.local', nombre: 'Ana Rojas', iniciales: 'AR', rol: 'Editor' };
    expect(UsuarioSchema.safeParse(ok).success).toBe(true);
    expect(UsuarioSchema.safeParse({ ...ok, rol: 'x' }).success).toBe(false);
  });

  it('claims', () => {
    const ok = {
      sub: 'abc',
      preferred_username: 'ana@demo.local',
      name: 'Ana Rojas',
      roles: ['Editor'],
      exp: 1800000000,
    };
    expect(ClaimsSchema.safeParse(ok).success).toBe(true);
    expect(ClaimsSchema.safeParse({ ...ok, roles: [] }).success).toBe(false);
    expect(ClaimsSchema.safeParse({ ...ok, exp: undefined }).success).toBe(false);
  });

  it('dev token', () => {
    expect(DevTokenRequestSchema.safeParse({ correo: 'ana@demo.local' }).success).toBe(true);
    expect(DevTokenRequestSchema.safeParse({}).success).toBe(false);
  });
});

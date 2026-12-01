import { describe, expect, it } from 'vitest';
import type { ItemConfig } from '../dominio/item.js';
import { sumarDias } from '../formato/fechas.js';
import { construirPropuesta, mesHasta, seccionesPublicables, type ColumnaMetadata } from './propuesta.js';

const AUDIT = { por: 'ana@bice.cl', porNombre: 'Ana', en: '2026-11-26T12:00:00Z', version: 1 };

const metadata: ColumnaMetadata[] = [
  { NOMBRE_TABLA: 'CMF', NOMBRE_COLUMNA: 'CMF_SDO_CAS_DIR_1', TIPO_DATO_BQ: 'NUMERIC' },
  { NOMBRE_TABLA: 'CMF', NOMBRE_COLUMNA: 'CMF_SDO_CAS_DIR_2_6', TIPO_DATO_BQ: 'NUMERIC' },
  { NOMBRE_TABLA: 'CMF', NOMBRE_COLUMNA: 'CMF_SDO_CAS_DIR_13_24', TIPO_DATO_BQ: 'NUMERIC' },
  { NOMBRE_TABLA: 'COMERCIAL', NOMBRE_COLUMNA: 'EDAD', TIPO_DATO_BQ: 'INT64' },
  { NOMBRE_TABLA: 'COMERCIAL', NOMBRE_COLUMNA: 'EXTRANJERO', TIPO_DATO_BQ: 'INT64' },
  { NOMBRE_TABLA: 'COMERCIAL', NOMBRE_COLUMNA: 'RUT', TIPO_DATO_BQ: 'INT64' },
  { NOMBRE_TABLA: 'ESTRATEGIA', NOMBRE_COLUMNA: 'ESTADO', TIPO_DATO_BQ: 'STRING' },
];

function item(parcial: Record<string, unknown>): ItemConfig {
  return { grupo: null, codigos: [], orden: 0, definicion: {}, ...AUDIT, ...parcial } as unknown as ItemConfig;
}
const restriccion = (parcial: Record<string, unknown>) => item({ seccion: 'restricciones', ...parcial });
const novedad = (parcial: Record<string, unknown>) => item({ seccion: 'novedades', ...parcial });
const parametro = (parcial: Record<string, unknown>) => item({ seccion: 'parametros', ...parcial });
const proceso = (data: Record<string, unknown>) => item({ id: 'proceso', seccion: 'proceso', tipo: 'proceso', data });

const filtros: ItemConfig[] = [
  restriccion({
    id: 'r_cast',
    nombre: 'Castigo directo',
    tipo: 'window',
    codigos: ['CMF_SDO_CAS_DIR_1', 'CMF_SDO_CAS_DIR_2_6', 'CMF_SDO_CAS_DIR_13_24'],
    definicion: { aplica: 'Ambos', motivo: 'Castigo CMF', buckets: [1, 6, 24], hasMonto: true },
    data: { on: true, meses: 6, monto: 0 },
  }),
  restriccion({
    id: 'r_edad',
    nombre: 'Edad',
    tipo: 'range',
    codigos: ['FECHA_NAC'],
    definicion: { aplica: 'Prospectos' },
    data: { on: false, value: [18, 75] },
  }),
  restriccion({
    id: 'r_extranjero',
    nombre: 'Extranjero',
    tipo: 'flag',
    codigos: ['EXTRANJERO'],
    definicion: { aplica: 'Clientes' },
    data: { on: true, value: true },
  }),
  restriccion({
    id: 'r_reserva',
    nombre: 'Oferta reservada',
    tipo: 'flag',
    codigos: ['NO_EXISTE'],
    data: { on: true, value: true },
  }),
  restriccion({
    id: 'r_renta_min',
    nombre: 'Renta mínima',
    tipo: 'slider',
    definicion: { aplica: 'Prospectos' },
    data: { on: true, value: 2200000 },
  }),
  restriccion({ id: 'r_renta_vig', nombre: 'Vigencia', tipo: 'slider', data: { on: true, value: 62 } }),
  novedad({
    id: 'n_estado',
    grupo: 'ESTRATEGIA',
    nombre: 'Estado',
    tipo: 'literal',
    codigos: ['ESTADO'],
    data: { on: true },
  }),
  novedad({
    id: 'n_rango',
    grupo: 'CMF',
    nombre: 'Rango',
    tipo: 'rango',
    codigos: ['CMF_SDO_CAS_DIR_1'],
    data: { on: true, monto: 1000, meses: 3 },
  }),
  novedad({
    id: 'n_fuera',
    grupo: 'CMF',
    nombre: 'Fuera',
    tipo: 'literal',
    codigos: ['NO_EXISTE'],
    data: { on: true },
  }),
];

const parametros: ItemConfig[] = [
  parametro({ id: 'p_ventana', tipo: 'range', data: { value: [23, 4] } }),
  parametro({ id: 'p_bloqueo', tipo: 'lockwin', data: { value: [23, 4] } }),
  parametro({ id: 'p_full', tipo: 'date', data: { value: null } }),
  proceso({ activo: true, hasta: null }),
];

const excepciones = [
  {
    rut: '9876543-k',
    tipo: 'NUNCA',
    motivo: 'Fraude',
    vigenteHasta: null,
    actualizadoPor: 'ana@bice.cl',
    actualizadoEn: '2026-11-26T12:00:00Z',
  },
];

function propuesta(extra: Partial<Parameters<typeof construirPropuesta>[0]> = {}) {
  return construirPropuesta({ filtros, parametros, excepciones, metadata, hoy: '2026-11-26', ...extra });
}

describe('mesHasta y sumarDias', () => {
  it('leen el tramo del nombre de la columna', () => {
    expect(mesHasta('CAST_INT_2_6')).toBe(6);
    expect(mesHasta('CAST_INT_1')).toBe(1);
    expect(mesHasta('CMF_DEU_DIR_VEN')).toBeNull();
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('construirPropuesta', () => {
  const p = propuesta();
  const cond = (regla: string) => p.condiciones.filter((c) => c['regla_id'] === regla);

  it('publica una regla por restricción, salvo la vigencia de renta que pasa a parámetro', () => {
    expect(p.reglas.map((r) => r['regla_id'])).toEqual([
      'r_cast',
      'r_edad',
      'r_extranjero',
      'r_reserva',
      'r_renta_min',
    ]);
  });

  it('ventana con monto: una condición por columna dentro de los meses', () => {
    expect(cond('r_cast').map((c) => c['nombre_columna'])).toEqual(['CMF_SDO_CAS_DIR_1', 'CMF_SDO_CAS_DIR_2_6']);
    expect(cond('r_cast')[0]).toMatchObject({
      nombre_tabla: 'CMF',
      operador: '<=',
      valor_corte: '0',
      nulo_cumple: true,
    });
  });

  it('ventana con columnas: una condición por columna marcada, sin importar los meses', () => {
    const con = (columnas: string[]) =>
      propuesta({
        filtros: filtros.map((f) =>
          f.id === 'r_cast' ? ({ ...f, data: { ...f.data, columnas } } as unknown as ItemConfig) : f,
        ),
      }).condiciones.filter((c) => c['regla_id'] === 'r_cast');
    expect(con(['CMF_SDO_CAS_DIR_13_24', 'CMF_SDO_CAS_DIR_1']).map((c) => c['nombre_columna'])).toEqual([
      'CMF_SDO_CAS_DIR_1',
      'CMF_SDO_CAS_DIR_13_24',
    ]);
    expect(con(['CMF_SDO_CAS_DIR_2_6']).map((c) => c['nombre_columna'])).toEqual(['CMF_SDO_CAS_DIR_2_6']);
  });

  it('marca, rango y sustitución de FECHA_NAC por EDAD', () => {
    expect(cond('r_extranjero')).toEqual([expect.objectContaining({ operador: '<>', valor_corte: '1' })]);
    expect(cond('r_edad')).toEqual([
      expect.objectContaining({
        nombre_tabla: 'COMERCIAL',
        nombre_columna: 'EDAD',
        operador: 'BETWEEN',
        valor_corte: '18',
        valor_corte_hasta: '75',
        nulo_cumple: false,
      }),
    ]);
  });

  it('usa autor y fecha del ítem; una regla inactiva lleva los datos de desactivación', () => {
    expect(p.reglas[0]).toMatchObject({
      estado_activo: true,
      version: 1,
      aplica_a: 'AMBOS',
      usuario_aplicador: 'ana@bice.cl',
      fecha_aplicacion: '2026-11-26T12:00:00Z',
      fecha_desactivacion: null,
    });
    expect(p.reglas[1]).toMatchObject({
      estado_activo: false,
      aplica_a: 'PROSPECTO',
      usuario_desactivador: 'ana@bice.cl',
      fecha_desactivacion: '2026-11-26T12:00:00Z',
    });
  });

  it('renta del prospecto y reglas sin traducción', () => {
    expect(p.reglas.find((r) => r['regla_id'] === 'r_renta_min')).toMatchObject({ tipo_regla: 'RENTA_PROSPECTO' });
    expect(cond('r_renta_min')).toHaveLength(0);
    expect(p.reglas.find((r) => r['regla_id'] === 'r_reserva')?.['efecto_oferta']).toBe('MANTENER');
    expect(p.observaciones.filter((o) => o.startsWith('r_')).map((o) => o.split(' ')[0])).toEqual(['r_reserva']);
  });

  it('parámetros: renta, vigencia y ventana de bloqueo (no p_bloqueo)', () => {
    expect(Object.fromEntries(p.parametros.map((x) => [x['parametro'], x['valor']]))).toEqual({
      MONTO_EXCLUSION_PROSPECTO: '2200000',
      DIAS_VIGENCIA_RENTA_INGRESADA: '62',
      HORA_BLOQUEO_INICIO_DESDE: '23',
      HORA_BLOQUEO_INICIO_HASTA: '4',
    });
  });

  it('novedades: solo las que están en la metadata; RANGO lleva monto y meses', () => {
    expect(p.novedades.map((n) => [n['nombre_tabla'], n['nombre_columna'], n['tipo_novedad']])).toEqual([
      ['ESTRATEGIA', 'ESTADO', 'LITERAL'],
      ['CMF', 'CMF_SDO_CAS_DIR_1', 'RANGO'],
    ]);
    expect(p.novedades[1]).toMatchObject({ monto_minimo: '1000', meses_minimos: 3 });
    expect(p.observaciones.filter((o) => o.startsWith('Novedad'))).toHaveLength(1);
  });

  it('excepciones: separa RUT y DV', () => {
    expect(p.excepciones).toEqual([expect.objectContaining({ rut: 9876543, dv: 'K', decision: 'NUNCA' })]);
  });
});

describe('opción incluir', () => {
  it('por defecto publica todo', () => {
    const p = propuesta();
    expect(p.novedades.length).toBeGreaterThan(0);
    expect(p.excepciones.length).toBeGreaterThan(0);
    expect(p.parametros.length).toBeGreaterThan(0);
  });

  it('apaga cada tabla por separado y deja intacto el resto', () => {
    const completa = propuesta();
    const sinExc = propuesta({ incluir: { excepciones: false } });
    expect(sinExc.excepciones).toEqual([]);
    expect({ ...sinExc, excepciones: completa.excepciones }).toEqual(completa);

    expect(propuesta({ incluir: { novedades: false } }).novedades).toEqual([]);
    const sinParam = propuesta({ incluir: { parametros: false } });
    expect(sinParam.parametros).toEqual([]);
    expect(sinParam.reglas).toEqual(completa.reglas);
    expect(sinParam.control).toEqual(completa.control);
  });
});

describe('control del envío', () => {
  const con = (procesoData: Record<string, unknown>, full: string | null) =>
    propuesta({
      parametros: [proceso(procesoData), parametro({ id: 'p_full', tipo: 'date', data: { value: full } })],
    }).control;

  it('operación normal: una fila desde hoy', () => {
    expect(con({ activo: true, hasta: null }, null)).toEqual([
      expect.objectContaining({ fecha_desde: '2026-11-26', solicitar_pausa: false, tipo_envio: 'NORMAL' }),
    ]);
  });

  it('pausa hasta una fecha y full: una fila por tramo', () => {
    expect(
      con({ activo: false, hasta: '2026-11-28' }, '2026-11-30').map((f) => [
        f['fecha_desde'],
        f['solicitar_pausa'],
        f['tipo_envio'],
      ]),
    ).toEqual([
      ['2026-11-26', true, 'MASIVO'],
      ['2026-11-29', false, 'MASIVO'],
      ['2026-12-01', false, 'NORMAL'],
    ]);
  });

  it('el autor y la fecha son los del parámetro actualizado más reciente', () => {
    const [fila] = propuesta({
      parametros: [
        proceso({ activo: true, hasta: null }),
        parametro({
          id: 'p_full',
          tipo: 'date',
          data: { value: null },
          por: 'luis@bice.cl',
          en: '2026-11-27T10:00:00-03:00',
        }),
      ],
    }).control;
    expect(fila).toMatchObject({ usuario_operador: 'luis@bice.cl', fecha_actualizacion: '2026-11-27T10:00:00-03:00' });
  });
});

describe('seccionesPublicables', () => {
  const items = [
    item({ id: 'r1', seccion: 'restricciones' }),
    item({ id: 'n1', seccion: 'novedades' }),
    item({ id: 'p1', seccion: 'parametros' }),
    item({ id: 'pr1', seccion: 'proceso' }),
  ];

  it('restricciones y novedades van a filtros; parametros y proceso van a parametros', () => {
    const { filtros, parametros } = seccionesPublicables(items);
    expect(filtros.map((i) => i.id)).toEqual(['r1', 'n1']);
    expect(parametros.map((i) => i.id)).toEqual(['p1', 'pr1']);
  });

  it('ningún ítem queda en los dos grupos ni se pierde', () => {
    const { filtros, parametros } = seccionesPublicables(items);
    expect([...filtros, ...parametros]).toHaveLength(items.length);
  });

  it('lista vacía da grupos vacíos', () => {
    expect(seccionesPublicables([])).toEqual({ filtros: [], parametros: [] });
  });
});

describe('construirPropuesta: los límites de las barras no se publican', () => {
  const conLimites = filtros.map((f) => {
    if (f.id === 'r_renta_min' || f.id === 'r_renta_vig') {
      return { ...f, data: { ...f.data, min: 100000, max: 9000000 } } as ItemConfig;
    }
    if (f.id === 'r_cast') return { ...f, data: { ...f.data, montoMin: 50000, montoMax: 4000000 } } as ItemConfig;
    return f;
  });
  const sinLimites = filtros.map((f) => {
    if (f.id === 'r_renta_min' || f.id === 'r_renta_vig') return { ...f, data: { ...f.data, min: 0, max: 100 } };
    return f;
  }) as ItemConfig[];

  it('mismos valores con límites distintos (o sin ellos): misma propuesta', () => {
    const base = propuesta();
    expect(propuesta({ filtros: conLimites })).toEqual(base);
    expect(propuesta({ filtros: sinLimites })).toEqual(base);
  });

  it('ningún campo publicado menciona los límites', () => {
    const texto = JSON.stringify(propuesta({ filtros: conLimites }));
    expect(texto).not.toContain('9000000');
    expect(texto).not.toContain('4000000');
  });
});

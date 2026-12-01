/**
 * Comparación pura entre lo que traduce `construirPropuesta` y lo que ya está publicado: decide qué insertar,
 * actualizar o borrar. Compara solo por columnas de negocio, nunca por `fecha_*` ni `usuario_*`. No toca Spanner.
 */
import type { Propuesta } from '@originacion/contracts';

export type Registro = Record<string, unknown>;

type Tipo = 'texto' | 'numero' | 'bool' | 'fecha';
export interface Columna {
  nombre: string;
  tipo: Tipo;
}
const col = (nombre: string, tipo: Tipo = 'texto'): Columna => ({ nombre, tipo });

/** Qué hacer con una tabla de clave natural. `borrar` lleva solo la clave, normalizada. */
export interface PlanTabla {
  insertar: Registro[];
  actualizar: Registro[];
  borrar: Registro[];
}

export interface PlanPublicacion {
  /** Versiones nuevas de reglas y sus condiciones (nunca se actualizan ni borran). */
  reglas: Registro[];
  condiciones: Registro[];
  novedades: PlanTabla;
  parametros: PlanTabla;
  /** `null` = no se tocan las excepciones. */
  excepciones: PlanTabla | null;
  control: PlanTabla;
}

/** Lo publicado que hace falta para comparar. `excepciones: null` = no se leyó. */
export interface Publicado {
  /** Solo la versión mayor de cada regla. */
  reglas: Registro[];
  /** Condiciones de esas versiones. */
  condiciones: Registro[];
  novedades: Registro[];
  parametros: Registro[];
  excepciones: Registro[] | null;
  control: Registro[];
}

export interface Sello {
  ahora: Date;
  usuario: string;
}

export function normalizar(v: unknown, tipo: Tipo): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  switch (tipo) {
    case 'numero': {
      // NUMERIC llega como objeto `{ value: '123' }` si no se pasa por texto.
      const n = Number(typeof v === 'object' && 'value' in v ? (v as { value: unknown }).value : v);
      return Number.isFinite(n) ? n : null;
    }
    case 'bool':
      return v === true || v === 'true';
    case 'fecha':
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      if (typeof v === 'object' && 'value' in v) return String((v as { value: unknown }).value).slice(0, 10);
      return String(v).slice(0, 10);
    default:
      return String(v);
  }
}

const firma = (fila: Registro, columnas: readonly Columna[]): string =>
  JSON.stringify(columnas.map((c) => normalizar(fila[c.nombre], c.tipo)));

const soloClave = (fila: Registro, clave: readonly Columna[]): Registro =>
  Object.fromEntries(clave.map((c) => [c.nombre, normalizar(fila[c.nombre], c.tipo)]));

/** Deja `publicadas` igual a `deseadas` por clave natural. Las filas escritas llevan el sello (fecha y autor). */
export function compararPorClave(
  deseadas: readonly Registro[],
  publicadas: readonly Registro[],
  clave: readonly Columna[],
  negocio: readonly Columna[],
  sello: Registro,
): PlanTabla {
  const actuales = new Map(publicadas.map((p) => [firma(p, clave), p]));
  const deseadasPorClave = new Map(deseadas.map((d) => [firma(d, clave), d]));
  const plan: PlanTabla = { insertar: [], actualizar: [], borrar: [] };
  for (const [k, d] of deseadasPorClave) {
    const actual = actuales.get(k);
    if (actual === undefined) plan.insertar.push({ ...d, ...sello });
    else if (firma(actual, negocio) !== firma(d, negocio)) plan.actualizar.push({ ...d, ...sello });
  }
  for (const [k, p] of actuales) if (!deseadasPorClave.has(k)) plan.borrar.push(soloClave(p, clave));
  return plan;
}

const NEGOCIO_REGLA = [
  col('nombre'),
  col('descripcion'),
  col('tipo_regla'),
  col('aplica_a'),
  col('motivo_exclusion'),
  col('efecto_oferta'),
  col('estado_activo', 'bool'),
];
const NEGOCIO_CONDICION = [
  col('nombre_tabla'),
  col('nombre_columna'),
  col('operador'),
  col('valor_corte'),
  col('valor_corte_hasta'),
  col('nulo_cumple', 'bool'),
];
const COLUMNAS_CONDICION = [
  'regla_id',
  'condicion_id',
  'nombre_tabla',
  'nombre_columna',
  'operador',
  'valor_corte',
  'valor_corte_hasta',
  'nulo_cumple',
];

const porCondicion = (a: Registro, b: Registro): number => Number(a['condicion_id']) - Number(b['condicion_id']);
const firmaRegla = (regla: Registro, condiciones: readonly Registro[]): string =>
  JSON.stringify([
    firma(regla, NEGOCIO_REGLA),
    [...condiciones].sort(porCondicion).map((c) => firma(c, NEGOCIO_CONDICION)),
  ]);

function agrupar(filas: readonly Registro[]): Map<string, Registro[]> {
  const mapa = new Map<string, Registro[]>();
  for (const f of filas) {
    const id = String(f['regla_id']);
    mapa.set(id, [...(mapa.get(id) ?? []), f]);
  }
  return mapa;
}

/**
 * Versiones nuevas de reglas: máxima publicada + 1, solo si cambia el negocio de la regla o de sus condiciones.
 * Una regla publicada y activa que ya no sale en la traducción se desactiva con una versión nueva.
 */
export function compararReglas(
  reglas: readonly Registro[],
  condiciones: readonly Registro[],
  publicado: Pick<Publicado, 'reglas' | 'condiciones'>,
  { ahora, usuario }: Sello,
): { reglas: Registro[]; condiciones: Registro[] } {
  const salida = { reglas: [] as Registro[], condiciones: [] as Registro[] };
  const condicionesDeseadas = agrupar(condiciones);
  const condicionesPublicadas = agrupar(publicado.condiciones);
  const vigentes = new Map(publicado.reglas.map((r) => [String(r['regla_id']), r]));
  const vistas = new Set<string>();

  for (const regla of reglas) {
    const id = String(regla['regla_id']);
    vistas.add(id);
    const propias = condicionesDeseadas.get(id) ?? [];
    const actual = vigentes.get(id);
    if (
      actual !== undefined &&
      firmaRegla(actual, condicionesPublicadas.get(id) ?? []) === firmaRegla(regla, propias)
    ) {
      continue;
    }
    const version = Number(actual?.['version'] ?? 0) + 1;
    const activa = normalizar(regla['estado_activo'], 'bool') === true;
    salida.reglas.push({
      ...regla,
      version,
      fecha_aplicacion: ahora,
      usuario_aplicador: usuario,
      fecha_desactivacion: activa ? null : ahora,
      usuario_desactivador: activa ? null : usuario,
    });
    for (const c of propias) salida.condiciones.push({ ...c, version });
  }

  for (const [id, actual] of vigentes) {
    if (vistas.has(id) || normalizar(actual['estado_activo'], 'bool') !== true) continue;
    const version = Number(actual['version']) + 1;
    salida.reglas.push({
      ...actual,
      version,
      estado_activo: false,
      fecha_aplicacion: ahora,
      usuario_aplicador: usuario,
      fecha_desactivacion: ahora,
      usuario_desactivador: usuario,
    });
    for (const c of condicionesPublicadas.get(id) ?? []) salida.condiciones.push({ ...c, version });
  }
  return salida;
}

const CLAVE_NOVEDAD = [col('nombre_tabla'), col('nombre_columna')];
const NEGOCIO_NOVEDAD = [
  col('tipo_novedad'),
  col('monto_minimo', 'numero'),
  col('meses_minimos', 'numero'),
  col('descripcion'),
  col('estado_activo', 'bool'),
];
const CLAVE_PARAMETRO = [col('parametro')];
const NEGOCIO_PARAMETRO = [col('valor'), col('tipo_dato'), col('descripcion')];
const CLAVE_EXCEPCION = [col('rut', 'numero')];
const NEGOCIO_EXCEPCION = [col('dv'), col('decision'), col('motivo'), col('vigente_hasta', 'fecha')];
const CLAVE_CONTROL = [col('fecha_desde', 'fecha')];
const NEGOCIO_CONTROL = [col('solicitar_pausa', 'bool'), col('tipo_envio'), col('motivo_operacion')];

/**
 * Control del envío: solo filas con `fecha_desde >= hoy`. La fila de hoy se omite si en negocio es igual al estado
 * vigente (la de mayor `fecha_desde` anterior a hoy). Las pasadas no se tocan.
 */
export function compararControl(
  deseadas: readonly Registro[],
  publicadas: readonly Registro[],
  hoy: string,
  sello: Registro,
): PlanTabla {
  const fecha = (f: Registro) => String(normalizar(f['fecha_desde'], 'fecha'));
  const vigente = publicadas.filter((p) => fecha(p) < hoy).sort((a, b) => fecha(b).localeCompare(fecha(a)))[0];
  const futuras = deseadas.filter((d) => {
    if (fecha(d) < hoy) return false;
    const igualAlVigente = vigente !== undefined && firma(vigente, NEGOCIO_CONTROL) === firma(d, NEGOCIO_CONTROL);
    return !(fecha(d) === hoy && igualAlVigente);
  });
  return compararPorClave(
    futuras,
    publicadas.filter((p) => fecha(p) >= hoy),
    CLAVE_CONTROL,
    NEGOCIO_CONTROL,
    sello,
  );
}

/** Todo lo que hay que escribir para que lo publicado quede igual a la traducción. */
export function planificarPublicacion(
  propuesta: Propuesta,
  publicado: Publicado,
  hoy: string,
  sello: Sello,
): PlanPublicacion {
  const { reglas, condiciones } = compararReglas(propuesta.reglas, propuesta.condiciones, publicado, sello);
  const datos = { fecha_actualizacion: sello.ahora, usuario_actualizador: sello.usuario };
  return {
    reglas,
    condiciones: condiciones.map((c) => Object.fromEntries(COLUMNAS_CONDICION.concat('version').map((k) => [k, c[k]]))),
    novedades: compararPorClave(propuesta.novedades, publicado.novedades, CLAVE_NOVEDAD, NEGOCIO_NOVEDAD, datos),
    parametros: compararPorClave(propuesta.parametros, publicado.parametros, CLAVE_PARAMETRO, NEGOCIO_PARAMETRO, datos),
    excepciones:
      publicado.excepciones === null
        ? null
        : compararPorClave(propuesta.excepciones, publicado.excepciones, CLAVE_EXCEPCION, NEGOCIO_EXCEPCION, datos),
    control: compararControl(propuesta.control, publicado.control, hoy, {
      fecha_actualizacion: sello.ahora,
      usuario_operador: sello.usuario,
    }),
  };
}

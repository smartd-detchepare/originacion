/**
 * Convierte la configuración del mantenedor (ítems de `filtro` y `parametro_proceso`, y las excepciones de RUT) en las
 * filas del schema publicado para ingeniería de datos (V004: reglas, condiciones, novedades, excepciones, parámetros
 * y control). Función pura: no toca Spanner ni APIs de Node.
 *
 * Lectura de las condiciones: cada una dice lo que el RUT debe cumplir para SEGUIR en el proceso.
 */
import type { ItemConfig, OperadorExclusion } from '../dominio/item.js';
import { sumarDias } from '../formato/fechas.js';
import { columnasActivas, mesHasta } from '../reglas/columnas.js';

export { mesHasta };

/** Excepción de RUT tal como la necesita la traducción (autor y fecha de la última actualización incluidos). */
export interface ExcepcionPublicable {
  rut: string; // '12345678-K'
  tipo: string; // SIEMPRE | NUNCA
  motivo: string;
  vigenteHasta: string | null; // 'AAAA-MM-DD'
  actualizadoPor: string;
  actualizadoEn: string;
}

export interface ColumnaMetadata {
  NOMBRE_TABLA: string;
  NOMBRE_COLUMNA: string;
  TIPO_DATO_BQ: string | null;
}

/** Tablas que se pueden apagar de la salida. Todas se publican por defecto. */
export interface IncluirPublicacion {
  novedades?: boolean;
  excepciones?: boolean;
  parametros?: boolean;
}

export interface EntradaPropuesta {
  /** Restricciones y novedades (`filtro`). */
  filtros: ItemConfig[];
  /** Parámetros y proceso (`parametro_proceso`). */
  parametros: ItemConfig[];
  excepciones: ExcepcionPublicable[];
  metadata: ColumnaMetadata[];
  hoy: string; // 'AAAA-MM-DD' en America/Santiago
  incluir?: IncluirPublicacion;
}

/** Separa la configuración en `filtros` y `parametros` como los espera `construirPropuesta`. Única fuente para la API. */
export function seccionesPublicables(items: readonly ItemConfig[]): Pick<EntradaPropuesta, 'filtros' | 'parametros'> {
  return {
    filtros: items.filter((i) => i.seccion === 'restricciones' || i.seccion === 'novedades'),
    parametros: items.filter((i) => i.seccion === 'parametros' || i.seccion === 'proceso'),
  };
}

export interface Propuesta {
  reglas: Registro[];
  condiciones: Registro[];
  novedades: Registro[];
  excepciones: Registro[];
  parametros: Registro[];
  control: Registro[];
  /** Lo que no se pudo publicar tal cual (columnas fuera de la metadata, reglas sin condición posible). */
  observaciones: string[];
}

/** Renta mínima: su valor también se publica como parámetro (compatibilidad; la regla ya es una condición simple). */
const REGLA_RENTA = 'r_renta_min';
/** Columnas que se repiten en todos los tablones: no sirven para ubicar la tabla. */
const COMUNES = new Set(['RUT', 'ROW', 'FECHA_PROCESO']);

/** De la condición que EXCLUYE a la que el RUT debe cumplir para SEGUIR. */
const PERMANENCIA: Record<OperadorExclusion, string> = { '>': '<=', '<': '>=', '=': '<>' };

const APLICA: Record<string, string> = { Prospectos: 'PROSPECTO', Clientes: 'CLIENTE', Ambos: 'AMBOS' };

type Registro = Record<string, unknown>;

/** Valor editable del ítem (`data` sin la marca `on`), como lo guarda la columna `valor`. */
function valorDe(f: ItemConfig): Registro {
  const valor: Registro = { ...f.data };
  delete valor['on'];
  return valor;
}

/** Activo = marca `on` del ítem; los que no la tienen (parámetros) siempre lo están. */
function activoDe(f: ItemConfig): boolean {
  return (f.data as Registro)['on'] !== false;
}

function numero(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

interface Condicion {
  columna: string;
  operador: string;
  valor: string | null;
  hasta?: string | null;
  nuloCumple: boolean;
}

/**
 * Condiciones de permanencia de una restricción, invirtiendo el comparador de exclusión (`definicion.excluye`).
 * El valor de corte sale de lo que edita el analista (`monto` de la ventana, `value` de la barra) o, en las de solo
 * switch, de `excluye.valor`. Sin dato (NULL) no excluye: `nuloCumple` siempre es true.
 */
function condicionesDe(f: ItemConfig): { condiciones: Condicion[]; nota?: string } {
  const valor = valorDe(f);
  const excluye = f.definicion.excluye;
  const sinTraduccion = {
    condiciones: [],
    nota: `Tipo «${f.tipo}» sin traducción a condiciones de columna (falta el comparador de exclusión o compara dos columnas). Definir con ingeniería de datos.`,
  };
  if (!excluye) return sinTraduccion;
  const operador = PERMANENCIA[excluye.operador];
  const sobre = (columnas: string[], corte: number): Condicion[] =>
    columnas.map((columna) => ({ columna, operador, valor: String(corte), nuloCumple: true }));
  switch (f.tipo) {
    case 'window': {
      if (f.definicion.hasMonto !== true) return sinTraduccion;
      const columnas = columnasActivas({
        codigos: f.codigos,
        definicion: { buckets: f.definicion.buckets },
        data: {
          meses: numero(valor['meses']) ?? 0,
          columnas: Array.isArray(valor['columnas']) ? (valor['columnas'] as string[]) : undefined,
        },
      });
      return { condiciones: sobre(columnas, numero(valor['monto']) ?? 0) };
    }
    case 'flag': {
      // Solo switch: las columnas elegidas (sin elección, todas), con el valor fijo de la definición.
      const columnas = columnasActivas({
        codigos: f.codigos,
        definicion: {},
        data: { columnas: Array.isArray(valor['columnas']) ? (valor['columnas'] as string[]) : undefined },
      });
      return { condiciones: sobre(columnas, excluye.valor ?? 0) };
    }
    case 'slider': {
      const [columna] = f.codigos;
      const corte = numero(valor['value']);
      return columna && corte !== null ? { condiciones: sobre([columna], corte) } : sinTraduccion;
    }
    default:
      return sinTraduccion;
  }
}

/** Estado del envío por tramos de fecha, desde `hoy`: pausa del proceso y envío masivo (full). */
function filasControl(proceso: ItemConfig | undefined, full: ItemConfig | undefined, hoy: string): Registro[] {
  const vProceso = proceso ? valorDe(proceso) : undefined;
  const vFull = full ? valorDe(full) : undefined;
  const activo = vProceso?.['activo'] !== false;
  const pausaHasta = typeof vProceso?.['hasta'] === 'string' ? vProceso['hasta'] : null;
  const fullHasta = typeof vFull?.['value'] === 'string' ? vFull['value'] : null;

  const cortes = new Set([hoy]);
  if (!activo && pausaHasta && pausaHasta >= hoy) cortes.add(sumarDias(pausaHasta, 1));
  if (fullHasta && fullHasta >= hoy) cortes.add(sumarDias(fullHasta, 1));

  const ultimo = [proceso, full]
    .filter((p): p is ItemConfig => p !== undefined)
    .sort((a, b) => Date.parse(b.en) - Date.parse(a.en))[0];

  return [...cortes].sort().map((desde) => {
    const pausa = !activo && (pausaHasta === null || desde <= pausaHasta);
    const masivo = fullHasta !== null && desde <= fullHasta;
    const motivos = [
      pausa ? (pausaHasta ? `Proceso detenido hasta ${pausaHasta}` : 'Proceso detenido sin fecha de término') : null,
      masivo ? `Proceso full hasta ${fullHasta}` : null,
    ].filter((m): m is string => m !== null);
    return {
      fecha_desde: desde,
      solicitar_pausa: pausa,
      tipo_envio: masivo ? 'MASIVO' : 'NORMAL',
      motivo_operacion: motivos.length > 0 ? motivos.join('; ') : 'Operación normal',
      fecha_actualizacion: ultimo?.en ?? `${hoy}T00:00:00Z`,
      usuario_operador: ultimo?.por ?? 'carga-inicial',
    };
  });
}

export function construirPropuesta(entrada: EntradaPropuesta): Propuesta {
  const incluir = { novedades: true, excepciones: true, parametros: true, ...entrada.incluir };
  const tablaDe = new Map<string, string>();
  for (const m of entrada.metadata) if (!COMUNES.has(m.NOMBRE_COLUMNA)) tablaDe.set(m.NOMBRE_COLUMNA, m.NOMBRE_TABLA);
  const existe = new Set(entrada.metadata.map((m) => `${m.NOMBRE_TABLA}.${m.NOMBRE_COLUMNA}`));

  const salida: Propuesta = {
    reglas: [],
    condiciones: [],
    novedades: [],
    excepciones: [],
    parametros: [],
    control: [],
    observaciones: [],
  };

  const restricciones = entrada.filtros.filter((f) => f.seccion === 'restricciones');
  for (const f of restricciones) {
    const { condiciones, nota } = condicionesDe(f);

    const faltantes: string[] = [];
    let n = 0;
    for (const c of condiciones) {
      const tabla = tablaDe.get(c.columna);
      if (!tabla) {
        faltantes.push(c.columna);
        continue;
      }
      n += 1;
      salida.condiciones.push({
        regla_id: f.id,
        version: f.version,
        condicion_id: n,
        nombre_tabla: tabla,
        nombre_columna: c.columna,
        operador: c.operador,
        valor_corte: c.valor,
        valor_corte_hasta: c.hasta ?? null,
        nulo_cumple: c.nuloCumple,
      });
    }

    const notas: string[] = [];
    if (typeof f.definicion['desc'] === 'string') notas.push(f.definicion['desc']);
    if (faltantes.length > 0) notas.push(`Columnas fuera de la metadata: ${faltantes.join(', ')}.`);
    if (nota) notas.push(nota);
    if (n === 0) {
      salida.observaciones.push(`${f.id} (${f.nombre}): sin condiciones publicables. ${notas.join(' ')}`.trim());
    } else if (faltantes.length > 0) {
      salida.observaciones.push(`${f.id} (${f.nombre}): columnas fuera de la metadata: ${faltantes.join(', ')}.`);
    }

    salida.reglas.push({
      regla_id: f.id,
      version: f.version,
      nombre: f.nombre,
      descripcion: notas.length > 0 ? notas.join(' ') : null,
      tipo_regla: f.definicion.plantilla ?? 'CONDICIONES',
      aplica_a: APLICA[String(f.definicion['aplica'])] ?? 'AMBOS',
      motivo_exclusion: typeof f.definicion['motivo'] === 'string' ? f.definicion['motivo'] : f.nombre,
      efecto_oferta: 'DAR_DE_BAJA',
      estado_activo: activoDe(f),
      fecha_aplicacion: f.en,
      usuario_aplicador: f.por,
      fecha_desactivacion: activoDe(f) ? null : f.en,
      usuario_desactivador: activoDe(f) ? null : f.por,
    });
  }

  const novedades = incluir.novedades ? entrada.filtros.filter((x) => x.seccion === 'novedades') : [];
  for (const f of novedades) {
    const columna = f.codigos[0];
    const tabla = f.grupo;
    if (!tabla || !columna || !existe.has(`${tabla}.${columna}`)) {
      salida.observaciones.push(`Novedad ${tabla ?? '?'}.${columna ?? '?'}: no está en la metadata, no se publica.`);
      continue;
    }
    const rango = f.tipo === 'rango';
    const valor = valorDe(f);
    salida.novedades.push({
      nombre_tabla: tabla,
      nombre_columna: columna,
      tipo_novedad: rango ? 'RANGO' : 'LITERAL',
      monto_minimo: rango ? String(numero(valor['monto']) ?? 0) : null,
      meses_minimos: rango ? (numero(valor['meses']) ?? null) : null,
      descripcion:
        typeof f.definicion['detalle'] === 'string' && f.definicion['detalle'] !== '' ? f.definicion['detalle'] : null,
      estado_activo: activoDe(f),
      fecha_actualizacion: f.en,
      usuario_actualizador: f.por,
    });
  }

  for (const e of incluir.excepciones ? entrada.excepciones : []) {
    const [cuerpo, dv] = e.rut.split('-');
    salida.excepciones.push({
      rut: Number(cuerpo),
      dv: (dv ?? '').toUpperCase(),
      decision: e.tipo,
      motivo: e.motivo,
      vigente_hasta: e.vigenteHasta,
      fecha_actualizacion: e.actualizadoEn,
      usuario_actualizador: e.actualizadoPor,
    });
  }

  // Parámetros que usa el proceso. El bloqueo de edición (p_bloqueo) es solo del mantenedor y no se publica.
  const renta = restricciones.find((f) => f.id === REGLA_RENTA);
  const ventana = entrada.parametros.find((p) => p.id === 'p_ventana');
  const param = (parametro: string, valor: unknown, tipo: string, descripcion: string, origen: ItemConfig) =>
    salida.parametros.push({
      parametro,
      valor: String(valor),
      tipo_dato: tipo,
      descripcion,
      fecha_actualizacion: origen.en,
      usuario_actualizador: origen.por,
    });
  const valorRenta = renta ? valorDe(renta)['value'] : undefined;
  const valorVentana = ventana ? valorDe(ventana)['value'] : undefined;
  if (incluir.parametros) {
    if (renta && numero(valorRenta) !== null) {
      param('MONTO_EXCLUSION_PROSPECTO', valorRenta, 'NUMERIC', 'Renta mínima del prospecto, en pesos', renta);
    }
    const horas = Array.isArray(valorVentana) ? (valorVentana as number[]) : null;
    if (ventana && horas?.length === 2) {
      param('HORA_BLOQUEO_INICIO_DESDE', horas[0], 'INT64', 'Desde esta hora no se acepta iniciar el proceso', ventana);
      param('HORA_BLOQUEO_INICIO_HASTA', horas[1], 'INT64', 'Hasta esta hora no se acepta iniciar el proceso', ventana);
    }
  }

  salida.control = filasControl(
    entrada.parametros.find((p) => p.id === 'proceso'),
    entrada.parametros.find((p) => p.id === 'p_full'),
    entrada.hoy,
  );

  return salida;
}

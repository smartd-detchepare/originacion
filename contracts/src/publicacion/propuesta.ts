/**
 * Convierte la configuración del mantenedor (ítems de `filtro` y `parametro_proceso`, y las excepciones de RUT) en las
 * filas del schema publicado para ingeniería de datos (V004: reglas, condiciones, novedades, excepciones, parámetros
 * y control). Función pura: no toca Spanner ni APIs de Node.
 *
 * Lectura de las condiciones: cada una dice lo que el RUT debe cumplir para SEGUIR en el proceso.
 */
import type { ItemConfig } from '../dominio/item.js';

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

/** Regla del AS-IS con plantilla propia (renta del prospecto según la vigencia de la renta ingresada). */
const REGLA_RENTA = 'r_renta_min';
/** No es una regla: es el parámetro de días de vigencia que usa la regla de renta. */
const REGLA_VIGENCIA_RENTA = 'r_renta_vig';
/** Mientras la reserva esté vigente el RUT no se evalúa, pero su oferta no se da de baja. */
const REGLAS_MANTIENEN_OFERTA = new Set(['r_reserva']);
/** Columna del tablón que reemplaza a la que nombra el prototipo (la edad ya viene calculada en COMERCIAL). */
const SUSTITUTOS: Record<string, string> = { FECHA_NAC: 'EDAD' };
/** Columnas que se repiten en todos los tablones: no sirven para ubicar la tabla. */
const COMUNES = new Set(['RUT', 'ROW', 'FECHA_PROCESO']);

const APLICA: Record<string, string> = { Prospectos: 'PROSPECTO', Clientes: 'CLIENTE', Ambos: 'AMBOS' };

/** Mes final del tramo que cubre una columna: CAST_INT_2_6 → 6, CAST_INT_1 → 1, CMF_DEU_DIR_VEN → null. */
export function mesHasta(codigo: string): number | null {
  const doble = /_(\d+)_(\d+)$/.exec(codigo);
  if (doble) return Number(doble[2]);
  const simple = /_(\d+)$/.exec(codigo);
  return simple ? Number(simple[1]) : null;
}

/** 'AAAA-MM-DD' + n días. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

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

/** Condiciones de permanencia de una restricción. `null` = no se puede expresar como condiciones de columna. */
function condicionesDe(f: ItemConfig): { condiciones: Condicion[]; nota?: string } {
  const valor = valorDe(f);
  const definicion: Registro = f.definicion;
  const codigos = f.codigos.map((c) => SUSTITUTOS[c] ?? c);
  switch (f.tipo) {
    case 'window': {
      const buckets = Array.isArray(definicion['buckets']) ? (definicion['buckets'] as number[]) : [];
      const meses = numero(valor['meses']) ?? 0;
      const conMonto = definicion['hasMonto'] === true;
      const monto = numero(valor['monto']) ?? 0;
      // Sin tramos (reglas semanales) se revisan todas las columnas; con tramos, las que caen dentro de la ventana.
      const enVentana = buckets.length === 0 ? codigos : codigos.filter((c) => (mesHasta(c) ?? 0) <= meses);
      return {
        condiciones: enVentana.map((columna) =>
          conMonto
            ? { columna, operador: '<=', valor: String(monto), nuloCumple: true }
            : { columna, operador: '<>', valor: '1', nuloCumple: true },
        ),
      };
    }
    case 'flag': {
      // La primera columna es la marca; las demás son de apoyo (ej. FECHA_MIN_CTA para extranjero).
      const [marca] = codigos;
      return marca
        ? { condiciones: [{ columna: marca, operador: '<>', valor: '1', nuloCumple: true }] }
        : { condiciones: [] };
    }
    case 'range': {
      const rango = Array.isArray(valor['value']) ? (valor['value'] as number[]) : [];
      const [columna] = codigos;
      if (!columna || rango.length !== 2) return { condiciones: [] };
      return {
        condiciones: [
          { columna, operador: 'BETWEEN', valor: String(rango[0]), hasta: String(rango[1]), nuloCumple: false },
        ],
      };
    }
    default:
      return {
        condiciones: [],
        nota: `Tipo «${f.tipo}» sin traducción a condiciones de columna (por ejemplo, compara dos columnas). Definir con ingeniería de datos.`,
      };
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
    if (f.id === REGLA_VIGENCIA_RENTA) continue;
    const esRenta = f.id === REGLA_RENTA;
    const { condiciones, nota } = esRenta ? { condiciones: [], nota: undefined } : condicionesDe(f);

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
    if (!esRenta && n === 0) {
      salida.observaciones.push(`${f.id} (${f.nombre}): sin condiciones publicables. ${notas.join(' ')}`.trim());
    } else if (faltantes.length > 0) {
      salida.observaciones.push(`${f.id} (${f.nombre}): columnas fuera de la metadata: ${faltantes.join(', ')}.`);
    }

    salida.reglas.push({
      regla_id: f.id,
      version: f.version,
      nombre: f.nombre,
      descripcion: notas.length > 0 ? notas.join(' ') : null,
      tipo_regla: esRenta ? 'RENTA_PROSPECTO' : 'CONDICIONES',
      aplica_a: APLICA[String(f.definicion['aplica'])] ?? 'AMBOS',
      motivo_exclusion: typeof f.definicion['motivo'] === 'string' ? f.definicion['motivo'] : f.nombre,
      efecto_oferta: REGLAS_MANTIENEN_OFERTA.has(f.id) ? 'MANTENER' : 'DAR_DE_BAJA',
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
      descripcion: typeof f.definicion['detalle'] === 'string' ? f.definicion['detalle'] : null,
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
  const vigencia = restricciones.find((f) => f.id === REGLA_VIGENCIA_RENTA);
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
  const valorVigencia = vigencia ? valorDe(vigencia)['value'] : undefined;
  const valorVentana = ventana ? valorDe(ventana)['value'] : undefined;
  if (incluir.parametros) {
    if (renta && numero(valorRenta) !== null) {
      param('MONTO_EXCLUSION_PROSPECTO', valorRenta, 'NUMERIC', 'Renta mínima del prospecto, en pesos', renta);
    }
    if (vigencia && activoDe(vigencia) && numero(valorVigencia) !== null) {
      param(
        'DIAS_VIGENCIA_RENTA_INGRESADA',
        valorVigencia,
        'INT64',
        'Hasta cuántos días después de PAU_FEC_ING se usa la renta líquida ingresada en vez de RENTA_FINAL',
        vigencia,
      );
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

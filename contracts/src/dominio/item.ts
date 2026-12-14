import { z } from 'zod';

/** Secciones que contienen ítems de configuración. */
export const SeccionSchema = z.enum(['restricciones', 'novedades', 'parametros', 'proceso']);
export type Seccion = z.infer<typeof SeccionSchema>;

/** Secciones que puede mencionar un evento de actividad (agrega excepciones, variables y usuarios). */
export const SeccionActividadSchema = z.enum([...SeccionSchema.options, 'excepciones', 'variables', 'usuarios']);
export type SeccionActividad = z.infer<typeof SeccionActividadSchema>;

/** Tipo de control del ítem (columna `tipo` de `filtro` y `parametro_proceso`). */
export const TipoItemSchema = z.enum([
  'window',
  'slider',
  'flag',
  'range',
  'rango',
  'literal',
  'date',
  'lockwin',
  'proceso',
]);
export type TipoItem = z.infer<typeof TipoItemSchema>;

export const FechaSchema = z.iso.date();
export const MarcaTiempoSchema = z.iso.datetime({ offset: true });

const HoraSchema = z.number().int().min(0).max(23);

// ---------------------------------------------------------------------------
// Definición: límites y textos del control, por tipo.
// ---------------------------------------------------------------------------

/** Comparador con que una restricción deja EXCLUIDO a un RUT. La publicación lo invierte a la condición de permanencia. */
export const OperadorExclusionSchema = z.enum(['>', '<', '=']);
export type OperadorExclusion = z.infer<typeof OperadorExclusionSchema>;

/**
 * Cuándo se excluye: `operador` y, en las de solo switch, el `valor` fijo (0 o 1). En las que tienen barra el valor sale
 * del dato que edita el analista (`monto` en las ventanas, `value` en la barra).
 */
export const ExcluyeSchema = z.strictObject({
  operador: OperadorExclusionSchema,
  valor: z.number().optional(),
});
export type Excluye = z.infer<typeof ExcluyeSchema>;

/** Plantillas de publicación con condición extra sobre fechas. */
export const PlantillaReglaSchema = z.enum(['CMF_SEMANAL']);
export type PlantillaRegla = z.infer<typeof PlantillaReglaSchema>;

const DefinicionComun = {
  /** Restricciones: operador de exclusión (y valor fijo en las de solo switch). */
  excluye: ExcluyeSchema.optional(),
  /** Restricciones: plantilla de publicación (`CMF_SEMANAL`: solo se evalúa si el corte semanal es el más nuevo). */
  plantilla: PlantillaReglaSchema.optional(),
  label: z.string().optional(),
  aplica: z.string().optional(),
  motivo: z.string().optional(),
  desc: z.string().optional(),
  detalle: z.string().optional(),
  /** Novedades: regla de recálculo del BBP, en texto (solo se muestra; la publicación no la usa). */
  regla: z.string().optional(),
  pending: z.boolean().optional(),
  missing: z.boolean().optional(),
  inactiva: z.boolean().optional(),
};

export const DefinicionPorTipo = {
  window: z.looseObject({
    ...DefinicionComun,
    // `buckets` vacío = filtro de corte semanal (sin ventana de meses).
    buckets: z.array(z.number().int().positive()),
    hasMonto: z.boolean().optional(),
  }),
  slider: z.looseObject({
    ...DefinicionComun,
    fmt: z.string(),
    min: z.number(),
    max: z.number(),
    step: z.number().positive(),
    dir: z.string().optional(),
    inv: z.string().optional(),
    unit: z.string().optional(),
  }),
  flag: z.looseObject({
    ...DefinicionComun,
    /** El analista puede elegir cuáles de las `codigos` aplican (engranaje de columnas). Sin esto, rigen todas. */
    elegirColumnas: z.boolean().optional(),
  }),
  range: z.looseObject({
    ...DefinicionComun,
    fmt: z.string(),
    unit: z.string().optional(),
    min: z.number(),
    max: z.number(),
    step: z.number().positive(),
  }),
  rango: z.looseObject({ ...DefinicionComun }),
  literal: z.looseObject({ ...DefinicionComun }),
  date: z.looseObject({ ...DefinicionComun }),
  lockwin: z.looseObject({ ...DefinicionComun }),
  proceso: z.looseObject({ ...DefinicionComun }),
} as const satisfies Record<TipoItem, z.ZodType>;

// ---------------------------------------------------------------------------
// Data: `{ on: activo, ...valor }` tal como la ve el frontend.
// ---------------------------------------------------------------------------

// `meses` admite 0 (corte semanal). Que `meses > 0` cuando la definición tiene buckets
// (y sea uno de ellos) lo valida la API contra la definición, no este esquema.
const DataWindow = z.strictObject({
  on: z.boolean(),
  meses: z.number().int().nonnegative(),
  monto: z.number().nonnegative().optional(),
  /** Columnas de `codigos` que se revisan (subconjunto, sin repetidos lo valida la API). Sin ellas rige la ventana. */
  columnas: z.array(z.string().min(1).max(120)).min(1).optional(),
  /** Límites del «Monto tolerado» (solo los cambia un Admin). Sin ellos rigen 0 y 2.000.000. */
  montoMin: z.number().optional(),
  montoMax: z.number().optional(),
});
/** Data de una ventana de tiempo con monto opcional (y límites del monto si los trae). */
export type DataWindow = z.infer<typeof DataWindow>;
/** `min` y `max` son los extremos de la barra (solo los cambia un Admin). Sin ellos rigen los de la definición. */
const DataSlider = z.strictObject({
  on: z.boolean(),
  value: z.number(),
  min: z.number().optional(),
  max: z.number().optional(),
});
/** Data de un deslizador (`value` y, si los trae, sus límites). */
export type DataSlider = z.infer<typeof DataSlider>;
const DataFlag = z.strictObject({
  on: z.boolean(),
  value: z.boolean(),
  /** Columnas de `codigos` que aplican (subconjunto, sin repetidos lo valida la API). Sin ellas rigen todas. */
  columnas: z.array(z.string().min(1).max(120)).min(1).optional(),
});
/** Restricción de tipo `range`: `{on, value:[desde, hasta]}` (desde ≤ hasta lo valida la API contra la definición). */
const DataRangeRestriccion = z.strictObject({ on: z.boolean(), value: z.tuple([z.number(), z.number()]) });
/** Parámetro de tipo `range` (horas): `{value:[h1, h2]}`. */
const DataRangeParametro = z.strictObject({ value: z.tuple([HoraSchema, HoraSchema]) });
const DataRango = z.strictObject({
  on: z.boolean(),
  monto: z.number().nonnegative(),
  meses: z.number().int().positive(),
});
const DataLiteral = z.strictObject({ on: z.boolean() });
const DataDate = z.strictObject({ value: FechaSchema.nullable() });
/** Ventana de bloqueo `[horaInicio, horaFin]`; cruza medianoche si fin ≤ inicio. */
const DataLockwin = z.strictObject({ value: z.tuple([HoraSchema, HoraSchema]) });
const DataProceso = z.strictObject({ activo: z.boolean(), hasta: FechaSchema.nullable() });

/**
 * `range` existe como restricción (con `on`) y como parámetro de horas (sin `on`):
 * comparten `tipo`, por eso su data es la unión de ambas formas. La sección del ítem las distingue.
 */
export const DataPorTipo = {
  window: DataWindow,
  slider: DataSlider,
  flag: DataFlag,
  range: z.union([DataRangeRestriccion, DataRangeParametro]),
  rango: DataRango,
  literal: DataLiteral,
  date: DataDate,
  lockwin: DataLockwin,
  proceso: DataProceso,
} as const satisfies Record<TipoItem, z.ZodType>;

/**
 * `data` de un cambio, sin `tipo` (el request no lo lleva): unión de todas las formas.
 * La API valida además contra la definición y el tipo del ítem guardado.
 */
export const DataItemSchema = z.union([
  DataWindow,
  DataSlider,
  DataFlag,
  DataRangeRestriccion,
  DataRangeParametro,
  DataRango,
  DataLiteral,
  DataDate,
  DataProceso,
]);
export type DataItem = z.infer<typeof DataItemSchema>;

// ---------------------------------------------------------------------------
// ItemConfig: unión discriminada por `tipo` con su definición y data.
// ---------------------------------------------------------------------------

const ItemBase = z.object({
  id: z.string().min(1).max(80),
  seccion: SeccionSchema,
  grupo: z.string().min(1).max(40).nullable(),
  nombre: z.string().min(1).max(200),
  codigos: z.array(z.string().min(1).max(120)),
  orden: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  por: z.string().min(1).max(256),
  porNombre: z.string().min(1).max(200),
  en: MarcaTiempoSchema,
});

function variante<T extends TipoItem, D extends z.ZodType, V extends z.ZodType>(tipo: T, definicion: D, data: V) {
  return ItemBase.extend({ tipo: z.literal(tipo), definicion, data });
}

export const ItemConfigSchema = z.discriminatedUnion('tipo', [
  variante('window', DefinicionPorTipo.window, DataPorTipo.window),
  variante('slider', DefinicionPorTipo.slider, DataPorTipo.slider),
  variante('flag', DefinicionPorTipo.flag, DataPorTipo.flag),
  variante('range', DefinicionPorTipo.range, DataPorTipo.range),
  variante('rango', DefinicionPorTipo.rango, DataPorTipo.rango),
  variante('literal', DefinicionPorTipo.literal, DataPorTipo.literal),
  variante('date', DefinicionPorTipo.date, DataPorTipo.date),
  variante('lockwin', DefinicionPorTipo.lockwin, DataPorTipo.lockwin),
  variante('proceso', DefinicionPorTipo.proceso, DataPorTipo.proceso),
]);
export type ItemConfig = z.infer<typeof ItemConfigSchema>;

/** Versión del servidor de un ítem (la que devuelve un conflicto). */
export const VersionServidorSchema = z.object({
  data: DataItemSchema,
  version: z.number().int().positive(),
  por: z.string().min(1).max(256),
  porNombre: z.string().min(1).max(200),
  en: MarcaTiempoSchema,
});
export type VersionServidor = z.infer<typeof VersionServidorSchema>;

import { z } from 'zod';
import { FechaSchema, MarcaTiempoSchema, SeccionActividadSchema } from '../dominio/item.js';

export const TipoEventoSchema = z.enum(['cambio', 'conflicto', 'proceso', 'ejecucion', 'sesion']);
export type TipoEvento = z.infer<typeof TipoEventoSchema>;

/** `GET /actividad?desde&hasta&tipo&usuario&seccion&q&pagina&tamano` (`desde`/`hasta`: días de America/Santiago, ambos incluidos). */
export const ActividadFiltrosSchema = z
  .object({
    desde: FechaSchema.optional(),
    hasta: FechaSchema.optional(),
    tipo: TipoEventoSchema.optional(),
    usuario: z.string().max(256).optional(),
    seccion: SeccionActividadSchema.optional(),
    q: z.string().trim().max(100).optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    tamano: z.coerce.number().int().min(1).max(200).default(25),
  })
  .refine((f) => f.desde === undefined || f.hasta === undefined || f.desde <= f.hasta, {
    message: 'La fecha desde no puede ser posterior a la fecha hasta',
    path: ['desde'],
  });
export type ActividadFiltros = z.infer<typeof ActividadFiltrosSchema>;

/** Evento unificado (cambio, conflicto, proceso, ejecución, sesión). */
export const EventoSchema = z.object({
  id: z.string().min(1),
  tipo: TipoEventoSchema,
  en: MarcaTiempoSchema,
  usuario: z.string().max(256).nullable(),
  usuarioNombre: z.string().max(200).nullable(),
  seccion: SeccionActividadSchema.nullable(),
  entidadId: z.string().max(80).nullable(),
  nombre: z.string().max(200).nullable(),
  accion: z.string().max(20).nullable(),
  antes: z.unknown().optional(),
  despues: z.unknown().optional(),
  version: z.number().int().positive().nullable(),
  loteId: z.string().nullable(),
  comentario: z.string().max(500).nullable(),
  sobrescribio: z.string().max(200).nullable(),
  detalle: z.string().max(500).nullable(),
});
export type Evento = z.infer<typeof EventoSchema>;

export const ActividadRespuestaSchema = z.object({
  items: z.array(EventoSchema),
  total: z.number().int().nonnegative(),
  pagina: z.number().int().min(1),
  tamano: z.number().int().min(1),
});
export type ActividadRespuesta = z.infer<typeof ActividadRespuestaSchema>;

/** Largo máximo del período del resumen (días, ambos extremos incluidos). */
export const RESUMEN_MAX_DIAS = 366;

/** Días del rango `[desde, hasta]`, ambos incluidos (aritmética en UTC: sin cambios de hora). */
export function diasDelRango(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000) + 1;
}

/** `GET /actividad/resumen?desde&hasta`: días `AAAA-MM-DD` de America/Santiago, ambos incluidos. */
export const ResumenQuerySchema = z
  .object({ desde: FechaSchema, hasta: FechaSchema })
  .refine((q) => q.desde <= q.hasta, {
    message: 'La fecha desde no puede ser posterior a la fecha hasta',
    path: ['desde'],
  })
  .refine((q) => q.desde > q.hasta || diasDelRango(q.desde, q.hasta) <= RESUMEN_MAX_DIAS, {
    message: `El período no puede superar ${RESUMEN_MAX_DIAS} días`,
    path: ['hasta'],
  });
export type ResumenQuery = z.infer<typeof ResumenQuerySchema>;

/**
 * KPI con el valor del período, el del período anterior (de igual largo, inmediatamente antes) y la variación %.
 * `variacionPct` = (valor − anterior) / anterior × 100, con un decimal; `0` si ambos son 0 y `null` si el
 * anterior es 0 y el valor no (no hay base de comparación). Nunca NaN ni Infinity.
 */
export const KpiSchema = z.object({
  valor: z.number().int().nonnegative(),
  anterior: z.number().int().nonnegative(),
  variacionPct: z.number().nullable(),
});
export type Kpi = z.infer<typeof KpiSchema>;

export const ResultadoEjecucionSchema = z.enum(['ok', 'error', 'detenida']);
export type ResultadoEjecucion = z.infer<typeof ResultadoEjecucionSchema>;

const CantidadSchema = z.number().int().nonnegative();

export const ResumenRespuestaSchema = z.object({
  desde: FechaSchema,
  hasta: FechaSchema,
  /** Largo del período en días (ambos extremos incluidos). */
  dias: z.number().int().min(1),
  /** Período anterior: mismos `dias`, termina el día antes de `desde`. */
  anteriorDesde: FechaSchema,
  anteriorHasta: FechaSchema,
  kpis: z.object({
    /** Eventos `cambio` y `conflicto` (los de `proceso`, `ejecucion` y `sesion` no cuentan). */
    cambios: KpiSchema,
    ejecucionesCorrectas: KpiSchema,
    ejecucionesConError: KpiSchema,
    /** Ejecuciones con resultado `detenida` («No se ejecutó»). */
    ejecucionesNoEjecutadas: KpiSchema,
    /** Usuarios distintos con al menos un `cambio` o `conflicto`. */
    analistas: KpiSchema,
    conflictos: KpiSchema,
  }),
  /**
   * Nombres de los analistas para el filtro de usuario: los usuarios activos y quienes figuran como autores en la
   * auditoría (aunque ya no estén activos), sin duplicados, en orden alfabético y sin «Sistema». No depende del período.
   */
  usuarios: z.array(z.string()),
  series: z.object({
    /** Un punto por cada día del período (en cero si no hubo cambios), de `desde` a `hasta`. */
    cambiosPorDia: z.array(z.object({ fecha: FechaSchema, cantidad: CantidadSchema })),
    /** Un punto por cada día; `resultado` y `detalle` son null si ese día no hubo ejecución (la última del día manda). */
    ejecucionesPorDia: z.array(
      z.object({
        fecha: FechaSchema,
        resultado: ResultadoEjecucionSchema.nullable(),
        detalle: z.string().nullable(),
      }),
    ),
    /** Usuarios con cambios en el período, de más a menos (desempate por nombre). */
    porUsuario: z.array(z.object({ usuario: z.string(), usuarioNombre: z.string(), cantidad: CantidadSchema })),
    /** Siempre restricciones, novedades y parámetros (en cero si no hubo); excepciones y variables solo si tuvieron cambios. */
    porSeccion: z.array(z.object({ seccion: SeccionActividadSchema, cantidad: CantidadSchema })),
  }),
});
export type ResumenRespuesta = z.infer<typeof ResumenRespuestaSchema>;

/** `GET /presencia`: conectados (visto hace menos de 75 s). */
export const PresenciaRespuestaSchema = z.array(
  z.object({ usuario: z.string(), usuarioNombre: z.string(), vistoEn: MarcaTiempoSchema }),
);
export type PresenciaRespuesta = z.infer<typeof PresenciaRespuestaSchema>;

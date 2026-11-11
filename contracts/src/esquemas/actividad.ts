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

/** `GET /actividad/resumen?desde&hasta` */
export const ResumenQuerySchema = z.object({ desde: FechaSchema, hasta: FechaSchema });
export type ResumenQuery = z.infer<typeof ResumenQuerySchema>;

/** KPI con variación (%) contra el período anterior; `variacionPct` es null si el período anterior es 0. */
export const KpiSchema = z.object({
  clave: z.string().min(1),
  valor: z.number(),
  anterior: z.number(),
  variacionPct: z.number().nullable(),
});
export type Kpi = z.infer<typeof KpiSchema>;

export const ResumenRespuestaSchema = z.object({
  desde: FechaSchema,
  hasta: FechaSchema,
  kpis: z.array(KpiSchema),
  series: z.object({
    cambiosPorDia: z.array(z.object({ fecha: FechaSchema, cantidad: z.number().int().nonnegative() })),
    ejecucionesPorDia: z.array(z.object({ fecha: FechaSchema, resultado: z.enum(['ok', 'error', 'detenida']) })),
    porUsuario: z.array(
      z.object({ usuario: z.string(), usuarioNombre: z.string(), cantidad: z.number().int().nonnegative() }),
    ),
    porSeccion: z.array(z.object({ seccion: SeccionActividadSchema, cantidad: z.number().int().nonnegative() })),
  }),
});
export type ResumenRespuesta = z.infer<typeof ResumenRespuestaSchema>;

/** `GET /presencia`: conectados (visto hace menos de 75 s). */
export const PresenciaRespuestaSchema = z.array(
  z.object({ usuario: z.string(), usuarioNombre: z.string(), vistoEn: MarcaTiempoSchema }),
);
export type PresenciaRespuesta = z.infer<typeof PresenciaRespuestaSchema>;

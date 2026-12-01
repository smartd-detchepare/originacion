import { z } from 'zod';

/** Variable booleana de entorno: solo acepta `true` o `false`. */
const booleanoEnv = (porDefecto: boolean) =>
  z
    .enum(['true', 'false'])
    .default(porDefecto ? 'true' : 'false')
    .transform((v) => v === 'true');

/** Variables de entorno de la API (ver `.env.example`). Falla al arrancar si algo falta o es inválido. */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    TZ_NEGOCIO: z.string().min(1).default('America/Santiago'),

    SPANNER_EMULATOR_HOST: z.string().default(''),
    GCP_PROJECT: z.string().min(1).default('smartd-local'),
    SPANNER_INSTANCE: z.string().min(1).default('local'),
    SPANNER_DATABASE: z.string().min(1).default('originacion-config'),

    AUTH_MODE: z.enum(['local', 'entra']).default('local'),
    DEV_JWT_SECRET: z.string().default(''),
    AZURE_TENANT_ID: z.string().default(''),
    AZURE_API_AUDIENCE: z.string().default('api://originacion-mantenedor'),
    AZURE_SPA_CLIENT_ID: z.string().default(''),

    FEATURE_EXCEPCIONES: booleanoEnv(false),
    POLL_MS: z.coerce.number().int().positive().default(2000),

    /** Hora simulada (`2026-11-10T23:30:00-03:00`) para probar el bloqueo horario. Solo se usa con NODE_ENV=development. */
    FAKE_NOW: z.string().default(''),

    /** Webhook de Teams (HTTPS). Vacío = outbox local en `api/tmp/teams-outbox.jsonl`. Es un secreto: nunca va a logs. */
    TEAMS_WEBHOOK_URL: z.string().default(''),
    /** URL base del front para el enlace de la tarjeta (`https://mantenedor.ejemplo.cl`). Vacía = `http://localhost:4200`. */
    WEB_URL_BASE: z.string().default(''),

    /** Schema donde se publica la configuración para el proceso diario. Es un identificador SQL: se valida estricto. */
    PUBLICACION_SCHEMA: z
      .string()
      .regex(/^[A-Za-z_][A-Za-z0-9_]{0,127}$/, 'Solo letras, números y _ (máx. 128), sin empezar con número')
      .default('mantenedor_propuesta'),
    /** `false` = no se publica nada (ambiente sin las tablas). */
    PUBLICACION_HABILITADA: booleanoEnv(true),

    SEED_DEMO: booleanoEnv(false),
  })
  .superRefine((env, ctx) => {
    const exigir = (campo: keyof typeof env, motivo: string) => {
      if (env[campo] === '') ctx.addIssue({ code: 'custom', path: [campo], message: `Obligatoria ${motivo}` });
    };
    if (env.FAKE_NOW !== '') {
      if (env.NODE_ENV === 'production') {
        ctx.addIssue({ code: 'custom', path: ['FAKE_NOW'], message: 'FAKE_NOW no se permite en producción' });
      } else if (!z.iso.datetime({ offset: true }).safeParse(env.FAKE_NOW).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['FAKE_NOW'],
          message: 'Debe ser fecha y hora ISO con zona, p. ej. 2026-11-10T23:30:00-03:00',
        });
      }
    }
    const urlHttp = (v: string): URL | null => {
      try {
        const u = new URL(v);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
      } catch {
        return null;
      }
    };
    if (env.TEAMS_WEBHOOK_URL !== '') {
      const u = urlHttp(env.TEAMS_WEBHOOK_URL);
      if (u === null || (env.NODE_ENV === 'production' && u.protocol !== 'https:')) {
        ctx.addIssue({
          code: 'custom',
          path: ['TEAMS_WEBHOOK_URL'],
          message: 'Debe ser una URL http(s) válida (solo https en producción)',
        });
      }
      if (env.NODE_ENV === 'production') exigir('WEB_URL_BASE', 'en producción con TEAMS_WEBHOOK_URL');
    }
    if (env.WEB_URL_BASE !== '' && urlHttp(env.WEB_URL_BASE) === null) {
      ctx.addIssue({ code: 'custom', path: ['WEB_URL_BASE'], message: 'Debe ser una URL http(s) válida' });
    }
    if (env.AUTH_MODE === 'local') {
      if (env.NODE_ENV === 'production') {
        ctx.addIssue({ code: 'custom', path: ['AUTH_MODE'], message: 'AUTH_MODE=local no se permite en producción' });
      }
      if (env.DEV_JWT_SECRET.length < 16) {
        ctx.addIssue({
          code: 'custom',
          path: ['DEV_JWT_SECRET'],
          message: 'Obligatoria con AUTH_MODE=local (mínimo 16 caracteres)',
        });
      }
    } else {
      exigir('AZURE_TENANT_ID', 'con AUTH_MODE=entra');
      exigir('AZURE_SPA_CLIENT_ID', 'con AUTH_MODE=entra');
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** Valida el entorno crudo; lanza un error legible (sin valores) si es inválido. */
export function validarEnv(crudo: Record<string, unknown>): Env {
  const resultado = EnvSchema.safeParse(crudo);
  if (!resultado.success) {
    const detalle = resultado.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`).join('; ');
    throw new Error(`Variables de entorno inválidas: ${detalle}`);
  }
  return resultado.data;
}

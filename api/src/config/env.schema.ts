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

    TEAMS_WEBHOOK_URL: z.string().default(''),

    SEED_DEMO: booleanoEnv(false),
  })
  .superRefine((env, ctx) => {
    const exigir = (campo: keyof typeof env, motivo: string) => {
      if (env[campo] === '') ctx.addIssue({ code: 'custom', path: [campo], message: `Obligatoria ${motivo}` });
    };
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

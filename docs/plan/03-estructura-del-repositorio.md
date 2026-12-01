# 03 · Estructura del repositorio

```
repository/                         (raíz del monorepo originacion-mantenedor)
├── package.json                    npm workspaces + scripts de la raíz
├── package-lock.json
├── .nvmrc                          26
├── tsconfig.base.json              strict, paths a @originacion/contracts
├── eslint.config.mjs               flat config (angular-eslint para web, typescript-eslint para api)
├── .prettierrc  .editorconfig  .gitignore
├── docker-compose.yml              emulador de Spanner
├── Dockerfile                      imagen única: build de web + api
├── .env.example                    variables de entorno locales (sin secretos reales)
├── .githooks/
│   └── pre-commit                  lint y pruebas unitarias antes de cada commit (git config core.hooksPath)
├── scripts/
│   └── verify.sh                   lint + test + test:int + build (reemplaza a la CI; git es solo local)
├── CLAUDE.md                       reglas para las sesiones de Claude
├── .claude/agents/                 implementador (Sonnet), implementador-rapido (Haiku), revisor (Opus)
├── docs/
│   ├── plan/                       este plan
│   └── PROMPT-nueva-sesion.md
├── contracts/                      paquete @originacion/contracts
│   └── src/
│       ├── index.ts
│       ├── dominio/                tipos de ítem, definiciones y valores por tipo
│       ├── esquemas/               esquemas Zod de requests y responses
│       ├── reglas/                 normRut, lockState, execInfo, valueText, chipText
│       └── formato/                clp, fechas, horas (es-CL, America/Santiago)
├── db/
│   ├── migrations/                 V001__esquema_inicial.sql, V002__..., V003__schema_mantenedor_bice.sql, V004__schema_mantenedor_propuesta.sql
│   ├── seed/
│   │   ├── definiciones.ts         restricciones, novedades y parámetros portados del prototipo
│   │   ├── demo.ts                 usuarios de prueba, auditoría y ejecuciones de ejemplo (180 días)
│   │   ├── excepciones.ts
│   │   ├── bice.ts + bice/         datos exportados del schema `mantenedor` de BICE (JSON sin cambios)
│   │   └── propuesta.ts            convierte la configuración en las filas de `mantenedor_propuesta`
│   └── scripts/
│       ├── setup-emulador.ts       crea instancia y base en el emulador
│       ├── migrate.ts              aplica migraciones pendientes
│       ├── seed.ts                 carga inicial idempotente (al final publica mantenedor_propuesta)
│       ├── propuesta.ts            publica la configuración actual en mantenedor_propuesta
│       └── where-tablones.ts       arma el WHERE de los tablones para ingeniería de datos (where.ts)
├── api/                            NestJS 12
│   └── src/
│       ├── main.ts  app.module.ts
│       ├── config/                 esquema Zod de variables de entorno
│       ├── common/                 zod pipe, filtro de errores, decoradores, zona horaria
│       ├── spanner/                SpannerModule global, helper de transacciones
│       ├── auth/                   guard JWT (jose), RolesGuard, @Roles, @Public, /me, /dev/token
│       ├── configuracion/          GET items, POST cambios (lote), sync
│       ├── excepciones/
│       ├── actividad/              listado y resumen
│       ├── presencia/
│       ├── auditoria/              AuditoriaService.registrar(tx, ...)
│       ├── notificaciones/         adaptador Teams (webhook) y outbox local
│       └── health/
└── web/                            Angular 22
    └── src/
        ├── main.ts  app.config.ts  app.routes.ts
        ├── styles/                 _tokens.scss, _base.scss, componentes globales
        ├── assets/                 Logo-banco-BICE.svg
        └── app/
            ├── core/               auth, interceptores, shell (sidebar, topbar), config runtime, toast, modal
            ├── state/              ConfiguracionStore (base, draft, remote, overwrite), SyncService
            ├── shared/ui/          switch, slider, slider doble, segctl, sí/no, select, popover info, chips,
            │                       kpi, banner, savebar, filtro, tag, avatar, pager, empty, gráficos
            └── features/
                ├── restricciones/  novedades/  parametros/  excepciones/  actividad/  variables/
                └── auth/           login de desarrollo, sesión cerrada
```

## Scripts de npm en la raíz

| Script | Qué hace |
| --- | --- |
| `npm run emulador` | `docker compose up -d spanner` |
| `npm run db:setup` | crea instancia y base en el emulador (idempotente) |
| `npm run db:migrate` | aplica migraciones pendientes |
| `npm run db:seed` | carga definiciones y datos de demo (idempotente; `--reset` borra y recarga) |
| `npm run db:reset` | setup + migrate + seed desde cero |
| `npm run db:metadata-sql` | escribe `db/seed/sql/metadata-tablones.sql` desde el JSON de la metadata (388 filas por schema, para los dos schemas) |
| `npm run db:propuesta` | publica la configuración actual en el schema `mantenedor_propuesta` |
| `npm run -s db:where -- [--fecha AAAA-MM-DD] [--novedades] [--salida archivo.sql]` | escribe el WHERE de BigQuery que filtra los tablones con lo publicado (ayuda para ingeniería de datos) |
| `npm run dev` | api (watch, puerto 3000) y web (`ng serve`, puerto 4200, proxy `/api` → 3000) en paralelo |
| `npm run lint` / `npm run format` | ESLint y Prettier en todo el monorepo |
| `npm test` | Vitest en contracts, api y web |
| `npm run test:int` | pruebas de integración de api contra el emulador |
| `npm run e2e` | Playwright contra `npm run dev` |
| `npm run build` | build de contracts, web y api; copia el build de web a `api/dist/public` |
| `npm run start:prod` | `node api/dist/main.js` sirviendo web y api en el puerto 8080 |
| `npm run verify` | todo lo que haría una CI: lint, test, test:int y build |
| `prepare` (automático en `npm ci`) | `git config core.hooksPath .githooks` |

## Convenciones

- Código, nombres de archivos y carpetas: en español para el dominio (`restricciones`, `excepcion`), inglés para lo técnico estándar (`guard`, `interceptor`, `store`).
- Nombres de archivos en kebab-case; un componente por archivo; plantillas y estilos en archivos separados cuando superen ~40 líneas.
- Commits con Conventional Commits y el ID de tarea: `feat(restricciones): tarjetas por tipo [T4.1]`.
- Git solo local, sin remoto. Rama por fase: `fase-4-pantallas`; merge local a `main` (`--no-ff`) al cerrar la fase con la revisión de Opus aprobada. Tag `fase-N` en cada cierre para poder volver atrás.
- Prohibido: `any` sin comentario, `console.log` en código de la app, secretos en el repositorio, RUT en logs.

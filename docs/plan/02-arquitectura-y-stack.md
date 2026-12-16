# 02 · Arquitectura y stack

## Arquitectura

```
Navegador ── HTTPS (una sola URL) ──► Cloud Run: originacion-mantenedor
                                        ├─ /*        build de Angular (`servirWeb` con `useStaticAssets`)
                                        └─ /api/**   NestJS ── transacciones ──► Spanner: originacion-config
                                                         └── tras el commit ──► webhook de Teams
Entra ID (MSAL) entrega el token; la API lo valida con las llaves públicas (JWKS).
En local: emulador de Spanner en Docker y login de desarrollo con tokens firmados por la API.
```

Reglas que no cambian:

- Angular nunca toca Spanner: todo pasa por la API.
- Toda escritura de configuración y su fila de auditoría van en **la misma transacción**.
- Bloqueo optimista: cada fila editable tiene `version`; si no coincide, 409 y no se guarda nada del lote.
- La lógica que deben compartir web y api (validación de RUT, cálculo del bloqueo horario, textos de valores, esquemas) vive en `contracts/`.

## Versiones (verificadas en npm el 10-11-2026)

| Pieza | Versión | Motivo |
| --- | --- | --- |
| Node.js | **26.x LTS** (26.13.0 instalado con nvm) | Angular 22 exige `^22.22.3 \|\| ^24.15.0 \|\| >=26`; Node 26 es la LTS vigente. Imagen Docker `node:26-slim` |
| TypeScript | **~6.0.3** | Angular 22.2 exige `>=6.0 <6.1`. TypeScript 7 aún no es compatible con Angular: no usarlo |
| Angular (`@angular/core`, `cli`, `build`, `cdk`) | **22.2.x** | Última estable |
| NestJS (`@nestjs/core`, `common`, `platform-express`, `testing`) | **12.4.x** | Última estable. Express 5 |
| `@nestjs/cli` / `@nestjs/schematics` | 12.0.x | |
| `@nestjs/config` | 12.1.x | Único paquete de configuración de Nest. No se usan `@nestjs/serve-static` (la web se sirve con `useStaticAssets`, ver doc 12) ni `@nestjs/swagger` (no incluido en el repo) |
| Zod | **4.6.x** | Esquemas compartidos y `z.toJSONSchema()` para OpenAPI |
| `@google-cloud/spanner` | **9.1.x** | Requiere Node ≥ 22 |
| `jose` | 6.2.x | Verificación de JWT con JWKS y firma de tokens de desarrollo |
| `@azure/msal-angular` / `@azure/msal-browser` | 6.3.x / 5.29.x | Login con Entra ID (modo `entra`) |
| Vitest | 5.1.x | Pruebas unitarias en web (builder de Angular) y api |
| Playwright (`@playwright/test`) | 1.65.x | Pruebas end-to-end |
| ESLint / `angular-eslint` / Prettier | 10.x / 22.6.x / 3.9.x | Calidad |
| Emulador de Spanner | `gcr.io/cloud-spanner-emulator/emulator:1.5.59` | Fijar la versión, no usar `latest` |

Al instalar, fijar versiones exactas en `package.json` (sin `^` en las dependencias principales) y commitear `package-lock.json`.

## Decisiones técnicas

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Monorepo | npm workspaces (`web`, `api`, `contracts`, `db`) | Simple, sin Nx; un `npm ci` en la raíz |
| Control de versiones | **Git solo local**, sin remoto. Rama por fase y merge local a `main`. Hook `pre-commit` y `npm run verify` reemplazan a la CI | Decisión del usuario; GitHub Actions se agrega solo si algún día hay remoto |
| Validación de DTO | **Zod 4 + `ZodValidationPipe` propio** en `api/src/common/zod` (≈ 40 líneas) | `nestjs-zod` 5.6 declara compatibilidad solo con `@nestjs/common` 10 y 11, no con 12. Si publican soporte para 12, se puede cambiar sin tocar los esquemas |
| JWT | `jose` (`jwtVerify` + `createRemoteJWKSet`) en un guard propio | Una sola librería para Entra ID y para el login local; evita passport |
| Logs | `ConsoleLogger` de Nest con `json: true` | Formato que Cloud Logging entiende, sin dependencias extra |
| Estado en Angular | Signals (`signal`, `computed`, `linkedSignal`) en servicios por feature; sin NgRx | El estado es acotado y el prototipo ya lo modela como base/draft/remote |
| Detección de cambios | Zoneless (sin `zone.js`) + `ChangeDetectionStrategy.OnPush` | Valor por defecto en Angular moderno |
| Componentes | Standalone, `inject()`, `input()`/`output()`/`model()`, control flow `@if/@for` | Prácticas actuales de Angular |
| Formularios | Los controles de edición son componentes propios con `model()`. Para modales (detener proceso, agregar RUT) usar Reactive Forms tipados; si en Angular 22 las Signal Forms ya no están marcadas como experimentales, se pueden usar | Evitar APIs experimentales en producción |
| Gráficos | Componentes propios con HTML y CSS, igual que el prototipo (columnas y barras horizontales) | El prototipo no usa librería; menos peso y mismo diseño |
| UI base | Angular CDK (Dialog, Overlay, a11y). Sin Material | Los estilos vienen del prototipo |
| Estilos | SCSS, tokens del prototipo como variables CSS en `web/src/styles/_tokens.scss`, fuente Poppins auto-alojada (`@fontsource/poppins`) | No depender de Google Fonts dentro de la red del banco |
| Zona horaria | `America/Santiago` para bloqueo horario, "hoy", fechas de detención y gráficos | El proceso y los analistas operan en Chile |
| Migraciones | Runner propio en `db/scripts/migrate.ts` con `database.updateSchema()` y tabla `mantenedor_config.schema_migrations` | Funciona igual en emulador y en GCP; Liquibase o wrench quedan como alternativa si DevSecOps lo exige |
| Pruebas | Vitest en web (`@angular/build:unit-test`) y api (con `unplugin-swc` para decoradores); integración de api contra el emulador; Playwright para e2e | Un solo runner para todo |

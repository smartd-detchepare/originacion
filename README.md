# originacion-mantenedor

Mantenedor web de filtros de Originación 2.0 (Banco BICE): restricciones, novedades, parámetros del proceso, excepciones por RUT, registro de actividad y catálogo de variables. Angular 22 y NestJS 12 en un solo servicio, con Cloud Spanner (emulador en local).

> Estado: fase 8 (cierre técnico). El avance tarea por tarea está en [`docs/plan/estado.md`](docs/plan/estado.md).

## Requisitos

| Herramienta | Versión | Nota |
| --- | --- | --- |
| nvm | cualquiera | Para usar Node 26 (`.nvmrc` = 26) |
| Node.js | 26 LTS | Instalado con nvm: `nvm install 26` |
| npm | 10 o superior | Viene con Node |
| Docker Desktop | 29 o superior | Corriendo. Lo usa el emulador de Spanner |
| Git | 2.x | Solo local: el repositorio no tiene remoto |

## Arranque paso a paso

1. Entra a la carpeta del proyecto y usa Node 26:

   ```bash
   source ~/.nvm/nvm.sh && nvm use
   ```

2. Instala las dependencias (también activa el hook de git):

   ```bash
   npm install
   ```

3. Levanta el emulador de Spanner en Docker (puerto `9010`):

   ```bash
   npm run emulador
   ```

4. Crea la instancia y la base, aplica las migraciones y carga los datos:

   ```bash
   npm run db:reset
   ```

   `db:reset` recarga las definiciones (y la demo si `SEED_DEMO=true`). El emulador guarda todo en memoria: si reinicias el contenedor, pierdes los datos y hay que volver a ejecutar este paso.

5. Inicia la API y la web en modo desarrollo:

   ```bash
   npm run dev
   ```

6. Abre <http://localhost:4200> y elige un usuario en `/login-dev`.

Las URL de desarrollo son:

| Qué | URL |
| --- | --- |
| Web (Angular) | <http://localhost:4200> |
| API (NestJS) | <http://localhost:3000/api/v1> |
| Login de desarrollo | <http://localhost:4200/login-dev> |

La web le pide datos a la API con un proxy (`web/proxy.conf.json`), así que solo se abre la web.

No hace falta copiar `.env.example` a `.env`: fuera de producción, la API y los scripts de base de datos usan `.env.example` si no existe `.env`. Si necesitas otros valores, crea tu `.env` (git lo ignora).

### Usuarios de demo (`/login-dev`)

Solo existen con `NODE_ENV=development` y `AUTH_MODE=local`, que son los valores por defecto.

| Usuario | Rol | Para qué sirve |
| --- | --- | --- |
| Pedro Soto | Editor | Edición normal |
| Ana Rojas | Editor | Conflictos: abrir en otra ventana |
| Luis Pérez | Admin | Catálogo de variables |
| Carla Muñoz | Lector | Solo lectura |

## Comandos

Todos se ejecutan desde la raíz del repositorio.

| Comando | Qué hace |
| --- | --- |
| `npm run emulador` | Levanta el emulador de Spanner con Docker (`docker compose up -d spanner`) |
| `npm run db:setup` | Crea la instancia y la base en el emulador si faltan |
| `npm run db:migrate` | Aplica las migraciones pendientes |
| `npm run db:seed` | Carga las definiciones (y la demo si `SEED_DEMO=true`). Con `-- --reset` borra y recarga las definiciones |
| `npm run db:reset` | `db:setup`, `db:migrate` y `db:seed -- --reset` en un paso |
| `npm run db:propuesta` | Publica la configuración actual en el schema `mantenedor_propuesta` (el seed ya lo hace al final) |
| `npm run -s db:where -- --ayuda` | Escribe el WHERE de BigQuery que filtra los tablones con lo publicado en `mantenedor_propuesta`. Opciones: `--fecha`, `--novedades`, `--salida` |
| `npm run dev` | API en `:3000` y web en `:4200` |
| `npm run lint` | ESLint en todo el repositorio |
| `npm run format` | Prettier en modo revisión (no cambia archivos) |
| `npm run format:fix` | Prettier: corrige el formato |
| `npm test` | Pruebas unitarias de `contracts`, `db`, `api` y `web` |
| `npm run test:int` | Pruebas de integración de la API contra el emulador |
| `npm run e2e` | Pruebas end-to-end con Playwright (incluye accesibilidad) |
| `npm run build` | Build de `contracts`, `web` y `api`, y copia de Angular a `api/dist/public` |
| `npm run start:prod` | Arranca `api/dist/main.js` (hay que ejecutar `build` antes). Puerto por defecto `8080` |
| `npm run verify` | Verificación completa: lint, formato, pruebas, emulador, build e imagen Docker. No publica nada |

## Variables de entorno

Los valores por defecto son los de la API (`api/src/config/env.schema.ts`). Ninguna fila incluye secretos reales.

| Variable | Qué hace | Ejemplo | Por defecto |
| --- | --- | --- | --- |
| `NODE_ENV` | Entorno: `development`, `test` o `production` | `development` | `development` |
| `PORT` | Puerto de la API | `3000` | `3000` (`start:prod` y la imagen usan `8080`) |
| `TZ_NEGOCIO` | Zona horaria del negocio | `America/Santiago` | `America/Santiago` |
| `SPANNER_EMULATOR_HOST` | Dirección del emulador de Spanner. Vacía en GCP | `localhost:9010` | Vacía en la API (los scripts de `db` usan `localhost:9010`) |
| `GCP_PROJECT` | Proyecto de Spanner | `smartd-local` | `smartd-local` |
| `SPANNER_INSTANCE` | Instancia de Spanner | `local` | `local` |
| `SPANNER_DATABASE` | Base de datos de Spanner | `originacion-config` | `originacion-config` |
| `AUTH_MODE` | `local` (login de desarrollo) o `entra` (Microsoft Entra ID) | `local` | `local` |
| `DEV_JWT_SECRET` | Clave del token del login de desarrollo. Mínimo 16 caracteres. Solo con `AUTH_MODE=local` | `cambiar-por-uno-largo` (texto de ejemplo) | Vacía; obligatoria con `AUTH_MODE=local` |
| `AZURE_TENANT_ID` | Tenant de Entra ID. Obligatoria con `AUTH_MODE=entra` | (vacía) | Vacía |
| `AZURE_API_AUDIENCE` | Audiencia que valida la API en el token | `api://originacion-mantenedor` | `api://originacion-mantenedor` |
| `AZURE_SPA_CLIENT_ID` | ID de cliente de la aplicación web en Entra ID. Obligatoria con `AUTH_MODE=entra` | (vacía) | Vacía |
| `FEATURE_EXCEPCIONES` | Muestra la pantalla de Excepciones por RUT (oculta en el prototipo) | `false` | `false` |
| `POLL_MS` | Cada cuántos milisegundos la web sincroniza la configuración | `2000` | `2000` |
| `FAKE_NOW` | Hora simulada para probar el bloqueo horario. Solo con `NODE_ENV=development` | `2026-11-10T23:30:00-03:00` | Vacía (hora real) |
| `TEAMS_WEBHOOK_URL` | Webhook de Teams (HTTPS). Es un secreto. Vacía = outbox local | (vacía) | Vacía |
| `WEB_URL_BASE` | URL de la web para el enlace de la tarjeta de Teams | `http://localhost:4200` | Vacía (usa `http://localhost:4200`) |
| `SEED_DEMO` | Carga los datos de demo con `npm run db:seed` | `true` | `false` (`.env.example` trae `true`) |

## Cómo probar los conflictos

Dos personas editando el mismo ítem:

1. Abre una ventana normal y otra privada (o dos navegadores distintos).
2. En una, entra como Pedro Soto. En la otra, entra como Ana Rojas. Ambas son Editor.
3. En la primera ventana, cambia una restricción y guarda.
4. En la segunda ventana, cambia la misma restricción y guarda. Aparece el modal «Conflicto de edición»: por cada ítem eliges qué versión conservar (la tuya o la del otro analista).
5. Si conservas tu versión, la auditoría registra que se sobrescribió el cambio ajeno. Revísalo en el registro de actividad.

## Cómo probar el bloqueo horario

El horario de bloqueo es de **23:00 a 04:00** (hora de Santiago). De noche no se puede editar, y la web muestra un banner.

Para simular la hora en local, define `FAKE_NOW` antes de `npm run dev`:

```bash
FAKE_NOW=2026-11-10T23:30:00-03:00 npm run dev
```

- Usa una fecha pasada. Una fecha futura puede dar error 500 en la presencia (ver `docs/plan/estado.md`).
- `FAKE_NOW` solo funciona con `NODE_ENV=development`. En cualquier otro entorno se ignora.
- Con esa hora, la edición queda bloqueada. Para volver a la hora real, arranca sin `FAKE_NOW`.

## Teams en local

Sin `TEAMS_WEBHOOK_URL`, cada guardado genera una tarjeta en el archivo local `api/tmp/teams-outbox.jsonl` (una línea JSON por tarjeta). Esa carpeta está en `.gitignore`.

Para revisarla:

```bash
tail -n 1 api/tmp/teams-outbox.jsonl
```

Para enviar las tarjetas a un canal real, define `TEAMS_WEBHOOK_URL` con la URL del webhook (HTTPS) y, si quieres que el enlace de la tarjeta apunte a tu web, `WEB_URL_BASE`. Ese valor es un secreto: no lo pongas en el repositorio ni en los logs.

## Imagen Docker

La imagen tiene la API y la web juntas, sin fuentes ni `.env`. Detalle completo en [`docs/plan/08-entorno-local.md`](docs/plan/08-entorno-local.md#imagen-única-docker).

```bash
docker build -t originacion .

npm run emulador && npm run db:reset
docker run --rm -p 8080:8080 --network repository_default \
  -e NODE_ENV=development -e AUTH_MODE=local -e DEV_JWT_SECRET=un-secreto-local-largo \
  -e SPANNER_EMULATOR_HOST=spanner:9010 \
  originacion
```

Abre <http://localhost:8080>. La red `repository_default` existe porque la carpeta se llama `repository`; revisa el nombre con `docker network ls`.

## Pruebas

- **Unitarias:** `npm test`.
- **Integración:** `npm run test:int` (necesita el emulador levantado).
- **End-to-end y accesibilidad:** `npm run e2e`. Levanta sus propias APIs y webs en otros puertos y usa su propia base (`originacion-e2e`). Para correr solo la accesibilidad: `npm run e2e -- accesibilidad`.
- Si Playwright dice que falta el navegador, instálalo con `npm exec -w e2e -- playwright install chromium`.

## Git y verificación (solo local)

- El repositorio no tiene remoto (`git remote -v` no muestra nada). No hay CI en GitHub.
- `npm install` ejecuta `prepare`, que configura `core.hooksPath` en `.githooks`.
- El hook `pre-commit` revisa solo los archivos del índice: lint y pruebas unitarias de lo que cambió. No corre `test:int`, build ni Docker.
- Para una verificación completa, ejecuta `npm run verify`. Levanta el emulador si no responde y construye la imagen Docker (sin publicarla).

## Estructura de carpetas

| Carpeta | Contenido |
| --- | --- |
| `web/` | Aplicación Angular 22 (standalone, signals, Tailwind v4) |
| `api/` | API NestJS 12: auth, configuración, auditoría, Teams |
| `contracts/` | Esquemas Zod y reglas compartidas entre web y api |
| `db/` | Migraciones, seed y scripts del emulador |
| `e2e/` | Pruebas Playwright (flujos y accesibilidad) |
| `docs/plan/` | Plan del proyecto, tareas, estado y decisiones |
| `scripts/` | `verify.sh` (verificación completa) |
| `.githooks/` | Hook `pre-commit` |

## Documentación

- Índice del plan: [`docs/plan/00-indice.md`](docs/plan/00-indice.md).
- Entorno local: [`docs/plan/08-entorno-local.md`](docs/plan/08-entorno-local.md).
- Calidad y pruebas: [`docs/plan/09-calidad-pruebas-y-revision.md`](docs/plan/09-calidad-pruebas-y-revision.md).
- Decisiones y pendientes: [`docs/plan/12-decisiones-y-pendientes.md`](docs/plan/12-decisiones-y-pendientes.md).
- Despliegue manual sin gcloud ni Docker local (Spanner Studio + Cloud Run): [`docs/despliegue-manual.md`](docs/despliegue-manual.md).

# 08 · Entorno local

## Requisitos

1. **Node 26 LTS** (instalado: 26.13.0). En la carpeta: `nvm use` (lee `.nvmrc`). Para que toda terminal nueva lo use: `nvm alias default 26`. `package.json` declara `engines.node >=26`.
2. Docker Desktop corriendo.
3. `npm ci` en la raíz.

## Emulador de Spanner (`docker-compose.yml`)

```yaml
services:
  spanner:
    image: gcr.io/cloud-spanner-emulator/emulator:1.5.59
    ports:
      - "9010:9010"   # gRPC (lo usa el cliente de Node)
      - "9020:9020"   # REST
```

El emulador guarda todo en memoria: al reiniciar el contenedor se pierden los datos y hay que correr `npm run db:reset`.

## Variables de entorno (`.env.example`)

```bash
NODE_ENV=development
PORT=3000
TZ_NEGOCIO=America/Santiago

# Spanner (emulador)
SPANNER_EMULATOR_HOST=localhost:9010
GCP_PROJECT=smartd-local
SPANNER_INSTANCE=local
SPANNER_DATABASE=originacion-config

# Autenticación
AUTH_MODE=local                      # local | entra
DEV_JWT_SECRET=cambiar-por-uno-largo # solo local
AZURE_TENANT_ID=
AZURE_API_AUDIENCE=api://originacion-mantenedor
AZURE_SPA_CLIENT_ID=

# Funcionalidades
FEATURE_EXCEPCIONES=false            # el prototipo la tiene oculta
POLL_MS=2000

# Notificaciones
TEAMS_WEBHOOK_URL=                   # vacío = outbox local en api/tmp/teams-outbox.jsonl
WEB_URL_BASE=                        # URL del front para el enlace de la tarjeta; vacío = http://localhost:4200

# Seed
SEED_DEMO=true
```

`.env` real nunca se commitea. En GCP los valores van como variables de Cloud Run y los secretos en Secret Manager.

## Primer arranque

```bash
npm ci
npm run emulador        # levanta el contenedor
npm run db:reset        # crea instancia y base, migra y carga datos
npm run db:metadata-sql # regenera db/seed/sql/metadata-tablones.sql (metadata de los tablones, dos schemas)
npm run db:definiciones-sql # regenera db/seed/sql/definiciones.sql (filtros, parámetros y config_estado desde db/seed/definiciones.ts)
npm run dev             # api en :3000 y web en :4200
```

Abrir `http://localhost:4200`, elegir un usuario de demo en `/login-dev` y empezar a editar.

## Imagen única (Docker)

La imagen (`Dockerfile`, `node:26-slim`, usuario `node` no root) trae solo `api/dist` (con el build de Angular en `api/dist/public`) y las dependencias de producción de `api` y `contracts`: sin fuentes, pruebas, `.env` ni devDependencies. La API sirve Angular y `/api/v1` en el puerto 8080; las rutas de Angular (`/restricciones`, …) devuelven `index.html`. `HEALTHCHECK` consulta `/api/v1/health`.

Sin Docker: `npm run build` (contracts, web, api y copia a `api/dist/public`) y `npm run start:prod` (`node api/dist/main.js`; `PORT` por defecto 8080).

```bash
docker build -t originacion .

# Con el emulador del compose: nombre de servicio en la red del compose
# (la red se llama `<carpeta>_default`; ver `docker network ls`)
npm run emulador && npm run db:reset
docker run --rm -p 8080:8080 --network repository_default \
  -e NODE_ENV=development -e AUTH_MODE=local -e DEV_JWT_SECRET=un-secreto-local-largo \
  -e SPANNER_EMULATOR_HOST=spanner:9010 \
  originacion
# Alternativa sin red compartida: -e SPANNER_EMULATOR_HOST=host.docker.internal:9010
```

Abrir `http://localhost:8080`. Variables mínimas: `SPANNER_EMULATOR_HOST` (solo con emulador; en GCP no se define), `GCP_PROJECT`, `SPANNER_INSTANCE` y `SPANNER_DATABASE` si difieren de los valores por defecto (`smartd-local`, `local`, `originacion-config`), y las de autenticación:

| Modo | Variables | `/api/v1/dev/token` |
| --- | --- | --- |
| Local (pruebas) | `NODE_ENV=development`, `AUTH_MODE=local`, `DEV_JWT_SECRET` (≥ 16 caracteres) | existe |
| Producción | `NODE_ENV=production` (por defecto en la imagen), `AUTH_MODE=entra`, `AZURE_TENANT_ID`, `AZURE_SPA_CLIENT_ID` | no existe (404) |

La imagen arranca en `NODE_ENV=production`: con `AUTH_MODE=local` la API se niega a iniciar, así que el login de desarrollo solo se enciende pidiéndolo de forma explícita. Nada sensible se hornea en la imagen: todo entra por variables de entorno (en Cloud Run, secretos desde Secret Manager). Con `NODE_ENV=development` también rige el bloqueo horario real; para probar escrituras fuera de horario añadir `-e FAKE_NOW=2026-11-24T12:00:00-03:00`.

## Login de desarrollo

| Usuario | Rol | Para probar |
| --- | --- | --- |
| Pedro Soto | Editor | Edición normal |
| Ana Rojas | Editor | Conflictos (abrir en otra ventana privada) |
| Luis Pérez | Admin | Catálogo de variables |
| Carla Muñoz | Lector | Solo lectura |

Para probar conflictos y presencia: dos ventanas (una normal y una privada) con usuarios distintos.

## Probar el bloqueo horario

La API acepta `FAKE_NOW=2026-11-10T23:30:00-03:00` solo en `NODE_ENV=development` para simular la hora, igual que `?hora=23:30` en el prototipo. Nunca se lee en producción.

## Verificación local

- `npm run verify` ejecuta `scripts/verify.sh`: lint, formato, pruebas unitarias, emulador (lo levanta si no responde en `:9010` y asegura instancia y base), pruebas de integración, build, build de la API y `docker build` de `originacion:verify`. No publica ni hace push; la etiqueta se borra al terminar. Se detiene en el primer fallo.
- Hook pre-commit (`.githooks/pre-commit`, activado con `npm run prepare` al instalar): solo mira los archivos en el índice; corre lint si hay `.ts`, `.html`, `.mjs` o `.js`, y las pruebas unitarias de `contracts`, `db`, `api` o `web` según lo tocado. No corre `test:int`, build ni Docker.
- Git es solo local: `git remote -v` está vacío. El hook no sustituye a un CI; no hay CI en GitHub.
- `git commit --no-verify` salta el hook. Úsalo solo con criterio, porque el commit entra sin verificar.

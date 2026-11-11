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
npm run dev             # api en :3000 y web en :4200
```

Abrir `http://localhost:4200`, elegir un usuario de demo en `/login-dev` y empezar a editar.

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

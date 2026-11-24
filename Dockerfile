# syntax=docker/dockerfile:1
#
# Imagen única del mantenedor: la API NestJS sirve también el build de Angular (api/dist/public).
#
#   docker build -t originacion .
#   docker run --rm -p 8080:8080 --env-file mi.env originacion
#
# SECRETOS: la imagen no trae .env ni ninguna variable sensible (el .dockerignore los excluye). Toda la
# configuración entra por variables de entorno en `docker run` / Cloud Run; los secretos, desde Secret Manager.
#
# MODO LOCAL / LOGIN DE DESARROLLO: `POST /api/v1/dev/token` y /login-dev solo existen con AUTH_MODE=local
# (+ DEV_JWT_SECRET) y NODE_ENV distinto de `production` (ver api/src/config/env.schema.ts: AUTH_MODE=local está
# prohibido en producción y la API no arranca). Esta imagen arranca por defecto en NODE_ENV=production, así que
# el login de desarrollo está APAGADO salvo que se pidan explícitamente NODE_ENV=development y AUTH_MODE=local.
# En producción: NODE_ENV=production, AUTH_MODE=entra, AZURE_TENANT_ID y AZURE_SPA_CLIENT_ID.

# ---------- 1. Build: contracts, web y api ----------
FROM node:26 AS build
WORKDIR /app

# Primero solo los manifiestos: la capa de `npm ci` se reutiliza mientras no cambien las dependencias.
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY db/package.json db/
COPY api/package.json api/
COPY web/package.json web/
COPY e2e/package.json e2e/
RUN npm ci --ignore-scripts

COPY tsconfig.base.json ./
COPY contracts contracts
COPY api api
COPY web web
# build de contracts, web y api; deja el build de Angular en api/dist/public
RUN npm run build

# ---------- 2. Dependencias de producción (api + contracts, sin devDependencies) ----------
FROM node:26 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY db/package.json db/
COPY api/package.json api/
COPY web/package.json web/
COPY e2e/package.json e2e/
RUN npm ci --omit=dev --ignore-scripts -w api -w contracts

# ---------- 3. Imagen final ----------
FROM node:26-slim
ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app

COPY --from=deps /app/node_modules node_modules
COPY --from=deps /app/api/node_modules api/node_modules
COPY package.json ./
COPY contracts/package.json contracts/
COPY api/package.json api/
COPY --from=build /app/contracts/dist contracts/dist
COPY --from=build /app/api/dist api/dist
# Carpeta del outbox local de Teams (solo se usa sin TEAMS_WEBHOOK_URL); escribible por el usuario no root.
RUN mkdir -p api/tmp && chown node:node api/tmp

USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "api/dist/main.js"]

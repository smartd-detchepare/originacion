#!/usr/bin/env bash
# Arma el paquete para desplegar en Cloud Run sin Docker en el equipo:
#   entregables/cloud-run/originacion-mantenedor/            (carpeta)
#   entregables/cloud-run/originacion-mantenedor-AAAAMMDD.zip
# No incluye .env, node_modules ni código fuente. Ver docs/despliegue-manual.md.
set -euo pipefail

cd "$(dirname "$0")/.."

if [ -s "$HOME/.nvm/nvm.sh" ]; then
  set +u
  # shellcheck disable=SC1091
  . "$HOME/.nvm/nvm.sh" >/dev/null
  nvm use 26 >/dev/null 2>&1 || true
  set -u
fi

npm run build

SALIDA="entregables/cloud-run"
PAQUETE="$SALIDA/originacion-mantenedor"
FECHA="$(date +%Y%m%d)"
ZIP="originacion-mantenedor-$FECHA.zip"

rm -rf "$PAQUETE" "$SALIDA"/originacion-mantenedor-*.zip
mkdir -p "$PAQUETE/contracts" "$PAQUETE/db" "$PAQUETE/api" "$PAQUETE/web" "$PAQUETE/e2e"

cp package.json package-lock.json "$PAQUETE/"
for ws in contracts db api web e2e; do
  cp "$ws/package.json" "$PAQUETE/$ws/"
done
cp -R contracts/dist "$PAQUETE/contracts/dist"
cp -R api/dist "$PAQUETE/api/dist"
# Los mapas de fuentes no hacen falta para ejecutar.
find "$PAQUETE" -name '*.map' -delete

cat > "$PAQUETE/Dockerfile" <<'DOCKER'
# Imagen de solo ejecución del mantenedor (el código ya viene compilado en api/dist y contracts/dist).
#   gcloud run deploy originacion-mantenedor --source . --region southamerica-west1
FROM node:26-slim
ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app

COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY db/package.json db/
COPY api/package.json api/
COPY web/package.json web/
COPY e2e/package.json e2e/
RUN npm ci --omit=dev --ignore-scripts -w api -w contracts

COPY contracts/dist contracts/dist
COPY api/dist api/dist
# Carpeta del outbox local de Teams (solo se usa sin TEAMS_WEBHOOK_URL); escribible por el usuario no root.
RUN mkdir -p api/tmp && chown node:node api/tmp

USER node
EXPOSE 8080
CMD ["node", "api/dist/main.js"]
DOCKER

cat > "$PAQUETE/LEEME.txt" <<TXT
Mantenedor de filtros de Originacion - paquete para Cloud Run ($FECHA)

Contenido: codigo ya compilado (api/dist con el front en api/dist/public, contracts/dist),
los package.json y el Dockerfile de solo ejecucion. No contiene secretos ni .env.

Cloud Run solo ejecuta imagenes de contenedor. Para construirla, desde esta carpeta:
  gcloud run deploy originacion-mantenedor --source . --region southamerica-west1
o construir la imagen con el Dockerfile incluido (docker build / Cloud Build).

La configuracion va por variables de entorno del servicio (GCP_PROJECT, SPANNER_INSTANCE,
SPANNER_DATABASE, AUTH_MODE, ...). Detalle en docs/despliegue-manual.md del repositorio.
TXT

( cd "$SALIDA" && zip -qr "$ZIP" originacion-mantenedor )

# Controles: nada sensible ni sobrante dentro del zip.
if unzip -Z1 "$SALIDA/$ZIP" | grep -E '(^|/)\.env|node_modules|\.map$'; then
  echo "ERROR: el zip contiene archivos que no deben ir." >&2
  exit 1
fi
echo "Paquete listo: $PAQUETE"
echo "Zip: $SALIDA/$ZIP ($(du -h "$SALIDA/$ZIP" | cut -f1))"

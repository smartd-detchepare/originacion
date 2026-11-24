#!/usr/bin/env bash
# Verificación local completa: lint, formato, pruebas, emulador, build e imagen Docker.
# No publica nada ni hace push. Sale con código distinto de 0 al primer fallo.
set -euo pipefail

cd "$(dirname "$0")/.."

# Carga nvm (Node 26) si está instalado; nvm no soporta `set -u`.
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  set +u
  # shellcheck disable=SC1091
  . "$HOME/.nvm/nvm.sh" >/dev/null
  nvm use 26 >/dev/null 2>&1 || true
  set -u
fi

IMAGEN_VERIFY="originacion:verify"
trap 'docker rmi "$IMAGEN_VERIFY" >/dev/null 2>&1 || true' EXIT

esta_arriba_emulador() {
  nc -z localhost 9010 >/dev/null 2>&1
}

asegurar_emulador() {
  if esta_arriba_emulador; then
    echo "El emulador ya responde en localhost:9010."
  else
    echo "El emulador no responde en localhost:9010. Levantando con npm run emulador..."
    npm run emulador || {
      echo "No se pudo levantar el emulador. ¿Está corriendo Docker Desktop?" >&2
      return 1
    }
    local intento
    for intento in $(seq 1 30); do
      if esta_arriba_emulador; then
        break
      fi
      echo "Esperando al emulador (intento $intento de 30)..."
      sleep 2
    done
    if ! esta_arriba_emulador; then
      echo "El emulador no responde en localhost:9010 tras 60 segundos. Revisa: docker compose logs spanner" >&2
      return 1
    fi
    echo "El emulador responde en localhost:9010."
  fi

  # Asegura instancia y base (es idempotente: crea solo lo que falte).
  npm run db:setup
}

PASO=0
TOTAL=8
inicio_total=$(date +%s)

paso() {
  local nombre="$1"
  shift
  PASO=$((PASO + 1))
  echo ""
  echo "==> [$PASO/$TOTAL] $nombre"
  local inicio
  inicio=$(date +%s)
  local rc=0
  "$@" || rc=$?
  local duracion=$(($(date +%s) - inicio))
  if [ "$rc" -ne 0 ]; then
    echo "FALLO en [$PASO/$TOTAL] $nombre (código $rc, ${duracion} s). Verificación detenida." >&2
    exit "$rc"
  fi
  echo "OK [$PASO/$TOTAL] $nombre (${duracion} s)"
}

paso "Lint" npm run lint
paso "Formato (prettier --check)" npm run format
paso "Pruebas unitarias" npm test
paso "Emulador Spanner e instancia" asegurar_emulador
paso "Pruebas de integración contra el emulador" npm run test:int
paso "Build (contracts, web, api)" npm run build
paso "Build de la API" npm -w api run build
paso "Imagen Docker (sin publicar)" docker build -t "$IMAGEN_VERIFY" .

echo ""
echo "Verificación completa en $(($(date +%s) - inicio_total)) s. Todo OK."

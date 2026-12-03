#!/usr/bin/env bash
# scripts/desplegar-render.sh - Despliega una imagen de la API en un servicio de Render mediante su deploy hook.
# Uso: RENDER_DEPLOY_HOOK=<url secreta> scripts/desplegar-render.sh <imagen ghcr.io/...:tag>
set -euo pipefail
IMAGEN="$1"
: "${RENDER_DEPLOY_HOOK:?Define el secreto RENDER_DEPLOY_HOOK del entorno}"
CODIFICADA=$(node -e "process.stdout.write(encodeURIComponent(process.argv[1]))" "$IMAGEN")
RESP=$(curl -fsS -X POST "${RENDER_DEPLOY_HOOK}&imgURL=${CODIFICADA}")
echo "✔ Render aceptó el despliegue de ${IMAGEN}: ${RESP}"

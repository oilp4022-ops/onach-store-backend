#!/usr/bin/env bash
# scripts/generar-entorno.sh - Genera el entorno de liberación (pruebas) con Docker Compose:
# MySQL 8 -> migración (esquema + catálogo + usuarios demo) -> API; espera a que /api/health responda 200.
# Uso: scripts/generar-entorno.sh [imagen]   (por defecto construye onach-api:local)
set -euo pipefail
export API_IMAGE="${1:-${API_IMAGE:-onach-api:local}}"
API_URL="http://localhost:${API_PORT:-3006}"
if [[ "$API_IMAGE" == "onach-api:local" ]]; then docker compose build api; else docker compose pull api migrar || true; fi
docker compose up -d db
docker compose run --rm migrar
docker compose up -d api
echo "Esperando a la API en $API_URL ..."
for i in $(seq 1 40); do
  if curl -fsS "$API_URL/api/health" -o /tmp/salud.json 2>/dev/null; then
    echo "✔ Entorno listo ($i intentos):"; cat /tmp/salud.json; echo; exit 0
  fi
  sleep 3
done
echo "✖ La API no respondió a tiempo"; docker compose logs --tail=80 api; exit 1

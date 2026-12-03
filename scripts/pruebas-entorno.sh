#!/usr/bin/env bash
# scripts/pruebas-entorno.sh - Ejecuta las pruebas en el entorno de liberación ya generado
# (scripts/generar-entorno.sh): humo, API contra MySQL real y carga con k6.
# Deja evidencias en resultados-entorno/: salidas, métricas, logs de la API y resumen de k6.
set -euo pipefail
cd "$(dirname "$0")/.."
API="${BASE_URL:-http://localhost:3006}"
OUT=resultados-entorno; mkdir -p "$OUT"
estado=0
echo "════ 1/3 Pruebas de humo ════"
node scripts/smoke.js "$API" "" "${GIT_SHA:-}" | tee "$OUT/humo.txt" || estado=1
echo "════ 2/3 Pruebas de API con MySQL real ════"
BASE_URL="$API" DB_HOST=127.0.0.1 DB_PORT="${DB_PORT_HOST:-3307}" DB_PASSWORD="${DB_PASSWORD:-onach_pruebas}" \
  npm run --silent test:entorno 2>&1 | tee "$OUT/api-entorno.txt" || estado=1
echo "════ 3/3 Prueba de carga (k6) ════"
docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD/tests/rendimiento:/scripts" -v "$PWD/$OUT:/out" -w /out \
  -e BASE_URL="$API" -e VUS="${K6_VUS:-50}" -e HOLD="${K6_HOLD:-1m}" grafana/k6:0.54.0 run --quiet /scripts/carga.js \
  2>&1 | tee "$OUT/k6.txt" || estado=1
curl -fsS "$API/api/metrics" > "$OUT/metricas.prom" || true
docker compose logs --no-color api > "$OUT/api.log" 2>&1 || true
echo "Evidencias en $OUT/: $(ls "$OUT" | tr '\n' ' ')"
exit $estado

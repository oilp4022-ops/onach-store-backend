#!/usr/bin/env bash
# scripts/empaquetar-frontend.sh - Genera el artefacto del frontend en dist/ (solo archivos públicos).
# Uso: API_URL=<url de la API> APP_ENV=<entorno> APP_VERSION=<versión> scripts/empaquetar-frontend.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
cp ./*.html style.css login-script.js netlify.toml dist/
cp -r js imagenes dist/
if [[ -n "${API_URL:-}" ]]; then
  node scripts/generar-config-frontend.js
  cp js/config.js dist/js/config.js
  git checkout -- js/config.js 2>/dev/null || true
fi
echo "✔ dist/: $(find dist -type f | wc -l) archivos, $(du -sh dist | cut -f1)"

#!/usr/bin/env bash
# scripts/desplegar-netlify.sh - Publica dist/ en Netlify.
# Uso: NETLIFY_AUTH_TOKEN=... NETLIFY_SITE_ID=... scripts/desplegar-netlify.sh <produccion|alias> "<mensaje>"
set -euo pipefail
DESTINO="$1"; MENSAJE="${2:-despliegue}"
: "${NETLIFY_AUTH_TOKEN:?falta NETLIFY_AUTH_TOKEN}"; : "${NETLIFY_SITE_ID:?falta NETLIFY_SITE_ID}"
if [[ "$DESTINO" == "produccion" ]]; then
  npx --yes netlify-cli@17 deploy --dir=dist --prod --message "$MENSAJE" --json > netlify.json
else
  npx --yes netlify-cli@17 deploy --dir=dist --alias "$DESTINO" --message "$MENSAJE" --json > netlify.json
fi
node -e "const j=require('./netlify.json');console.log('✔ Netlify:', j.deploy_url || j.url)"

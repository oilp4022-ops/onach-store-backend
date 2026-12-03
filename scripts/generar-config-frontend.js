#!/usr/bin/env node
// scripts/generar-config-frontend.js - Genera js/config.js para un entorno de despliegue.
// Uso: API_URL=https://onach-api-staging.onrender.com APP_ENV=preproduccion APP_VERSION=1.0.0 node scripts/generar-config-frontend.js
const fs = require('fs');
const path = require('path');
const apiUrl = process.env.API_URL;
if (!apiUrl || !/^https?:\/\//.test(apiUrl)) {
    console.error('✖ Define API_URL con la URL pública de la API del entorno (http/https).');
    process.exit(1);
}
const cfg = { env: process.env.APP_ENV || 'produccion', version: process.env.APP_VERSION || 'dev', commit: (process.env.GIT_SHA || '').slice(0, 7), apiUrl: apiUrl.replace(/\/$/, '') };
const js = `// Generado por scripts/generar-config-frontend.js — no editar a mano\nwindow.ONACH_CONFIG = ${JSON.stringify(cfg, null, 4)};\nwindow.ONACH_API_BASE = window.ONACH_CONFIG.apiUrl + '/api';\n`;
fs.writeFileSync(path.join(__dirname, '..', 'js', 'config.js'), js);
console.log(`✔ js/config.js -> ${cfg.env} (${cfg.apiUrl}) v${cfg.version}`);

// js/config.js - Configuración del frontend por entorno.
// En local se usa tal cual. El pipeline de CD lo reemplaza con scripts/generar-config-frontend.js
// para apuntar a la API del entorno (pruebas, preproducción o producción).
window.ONACH_CONFIG = window.ONACH_CONFIG || {
    env: 'local',
    version: 'dev',
    apiUrl: (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
        ? 'http://localhost:3006'
        : 'https://onach-api.onrender.com'
};
// Base de la API REST (con /api) usada por todos los módulos
window.ONACH_API_BASE = window.ONACH_CONFIG.apiUrl.replace(/\/$/, '') + '/api';

// observabilidad/logger.js - Registros (logs) estructurados en JSON, una línea por evento.
// Cada línea incluye servicio, entorno, versión y, si existe, el traceId de la petición,
// para poder correlacionar logs con trazas en Render Logs o cualquier agregador.
const contexto = require('./contexto');

const NIVELES = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
const nivelMinimo = () => NIVELES[(process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info')).toLowerCase()] ?? 20;
const base = () => ({
    service: 'onach-api',
    env: process.env.APP_ENV || 'local',
    version: process.env.APP_VERSION || require('../package.json').version
});

let salida = (linea) => process.stdout.write(linea + '\n');

function log(nivel, evento, campos = {}) {
    if (NIVELES[nivel] < nivelMinimo()) return;
    const ctx = contexto.actual();
    const registro = {
        ts: new Date().toISOString(),
        level: nivel,
        event: evento,
        ...base(),
        ...(ctx ? { traceId: ctx.traceId, spanId: ctx.spanId, requestId: ctx.requestId } : {}),
        ...campos
    };
    if (registro.err instanceof Error) registro.err = { message: registro.err.message, code: registro.err.code, stack: registro.err.stack };
    salida(JSON.stringify(registro));
}

module.exports = {
    debug: (e, c) => log('debug', e, c),
    info: (e, c) => log('info', e, c),
    warn: (e, c) => log('warn', e, c),
    error: (e, c) => log('error', e, c),
    _setSalida: (fn) => { salida = fn; } // pruebas
};

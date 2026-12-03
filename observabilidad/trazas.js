// observabilidad/trazas.js - Trazas distribuidas compatibles con W3C Trace Context (traceparent).
// Cada petición recibe un traceId (o continúa el del encabezado traceparent entrante) y cada operación
// relevante abre un span hijo. Los spans terminados se registran como logs JSON (event "span") y se
// conservan los últimos en memoria para consultarlos en /api/traces (solo administradores).
const crypto = require('crypto');
const contexto = require('./contexto');
const logger = require('./logger');

const hex = (bytes) => crypto.randomBytes(bytes).toString('hex');
const RECIENTES_MAX = 200;
const recientes = [];

function leerTraceparent(valor) {
    const m = /^00-([0-9a-f]{32})-([0-9a-f]{16})-0[01]$/.exec(String(valor || '').trim());
    return m && m[1] !== '0'.repeat(32) ? { traceId: m[1], parentSpanId: m[2] } : null;
}

function nuevoContexto(traceparent) {
    const padre = leerTraceparent(traceparent);
    return { traceId: padre ? padre.traceId : hex(16), spanId: hex(8), parentSpanId: padre ? padre.parentSpanId : null, requestId: hex(6) };
}

function registrarSpan(span) {
    recientes.push(span);
    if (recientes.length > RECIENTES_MAX) recientes.shift();
    logger.info('span', span);
}

/** Ejecuta fn dentro de un span hijo del contexto actual. */
async function span(nombre, atributos, fn) {
    const padre = contexto.actual();
    const ctx = { ...(padre || nuevoContexto()), parentSpanId: padre ? padre.spanId : null, spanId: hex(8) };
    const inicio = process.hrtime.bigint();
    let estado = 'ok';
    try {
        return await contexto.ejecutar(ctx, () => fn(ctx));
    } catch (err) {
        estado = 'error';
        atributos = { ...atributos, error: err.message };
        throw err;
    } finally {
        registrarSpan({ name: nombre, traceId: ctx.traceId, spanId: ctx.spanId, parentSpanId: ctx.parentSpanId,
            durationMs: Number(process.hrtime.bigint() - inicio) / 1e6, status: estado, attributes: atributos });
    }
}

module.exports = {
    nuevoContexto,
    leerTraceparent,
    span,
    registrarSpan,
    traceparent: (ctx) => `00-${ctx.traceId}-${ctx.spanId}-01`,
    recientes: (traceId) => (traceId ? recientes.filter((s) => s.traceId === traceId) : recientes.slice(-50))
};

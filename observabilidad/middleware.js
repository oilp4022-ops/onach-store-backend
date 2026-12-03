// observabilidad/middleware.js - Instrumenta cada petición: traza raíz, métricas HTTP y log de acceso.
const contexto = require('./contexto');
const trazas = require('./trazas');
const metricas = require('./metricas');
const logger = require('./logger');

function rutaPlantilla(req) {
    // Usa la ruta declarada (/api/productos/:id) para no crear una serie por cada id
    if (req.route && req.route.path) return (req.baseUrl || '') + req.route.path;
    return req.path.startsWith('/api') ? 'no_encontrada' : 'estatico';
}

function observabilidad(req, res, next) {
    const ctx = trazas.nuevoContexto(req.headers.traceparent);
    const inicio = process.hrtime.bigint();
    res.setHeader('traceparent', trazas.traceparent(ctx));
    res.setHeader('X-Request-Id', ctx.requestId);
    metricas.enCurso.inc();
    res.on('finish', () => {
        metricas.enCurso.dec();
        const seg = Number(process.hrtime.bigint() - inicio) / 1e9;
        const ruta = rutaPlantilla(req);
        const etiquetas = { method: req.method, route: ruta, status: String(res.statusCode) };
        metricas.httpPeticiones.inc(etiquetas);
        metricas.httpDuracion.observe({ method: req.method, route: ruta }, seg);
        const datos = { method: req.method, route: ruta, path: req.originalUrl.split('?')[0], status: res.statusCode, durationMs: Math.round(seg * 1000 * 100) / 100, ip: req.ip, userId: req.user ? req.user.id : undefined };
        contexto.ejecutar(ctx, () => {
            if (ruta === '/api/health' || ruta === '/api/metrics') return logger.debug('http_request', datos);
            if (res.statusCode >= 500) logger.error('http_request', datos);
            else if (res.statusCode >= 400) logger.warn('http_request', datos);
            else logger.info('http_request', datos);
            trazas.registrarSpan({ name: `${req.method} ${ruta}`, traceId: ctx.traceId, spanId: ctx.spanId, parentSpanId: ctx.parentSpanId, durationMs: datos.durationMs, status: res.statusCode >= 500 ? 'error' : 'ok', attributes: { 'http.status_code': res.statusCode } });
        });
    });
    contexto.ejecutar(ctx, next);
}

module.exports = { observabilidad };

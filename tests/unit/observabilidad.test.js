// Pruebas unitarias - observabilidad (métricas, trazas y logs)
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const metricas = require('../../observabilidad/metricas');
const trazas = require('../../observabilidad/trazas');
const logger = require('../../observabilidad/logger');
const contexto = require('../../observabilidad/contexto');

describe('UT-04 Métricas en formato Prometheus', () => {
    test('el contador acumula por combinación de etiquetas', () => {
        metricas.pedidos.inc({ result: 'pagado' });
        metricas.pedidos.inc({ result: 'pagado' });
        metricas.pedidos.inc({ result: 'sin_stock' });
        assert.equal(metricas.pedidos.valor({ result: 'pagado' }), 2);
        assert.match(metricas.exponer(), /onach_orders_total\{result="pagado"\} 2/);
    });
    test('el histograma expone cubetas acumuladas, suma y conteo', () => {
        metricas.httpDuracion.observe({ method: 'GET', route: '/x' }, 0.03);
        metricas.httpDuracion.observe({ method: 'GET', route: '/x' }, 0.3);
        const txt = metricas.exponer();
        assert.match(txt, /onach_http_request_duration_seconds_bucket\{method="GET",route="\/x",le="0.05"\} 1/);
        assert.match(txt, /onach_http_request_duration_seconds_bucket\{method="GET",route="\/x",le="0.5"\} 2/);
        assert.match(txt, /onach_http_request_duration_seconds_count\{method="GET",route="\/x"\} 2/);
    });
    test('incluye # HELP / # TYPE y métricas de proceso y versión', () => {
        const txt = metricas.exponer();
        assert.match(txt, /# TYPE onach_http_requests_total counter/);
        assert.match(txt, /onach_process_uptime_seconds \d+/);
        assert.match(txt, /onach_build_info\{.*version=".+".*\} 1/);
    });
});

describe('UT-05 Trazas W3C Trace Context', () => {
    test('continúa un traceparent válido y genera un span nuevo', () => {
        const ctx = trazas.nuevoContexto('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01');
        assert.equal(ctx.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');
        assert.equal(ctx.parentSpanId, '00f067aa0ba902b7');
        assert.match(ctx.spanId, /^[0-9a-f]{16}$/);
    });
    test('ignora traceparent inválido y crea una traza nueva', () => {
        const ctx = trazas.nuevoContexto('basura');
        assert.match(ctx.traceId, /^[0-9a-f]{32}$/);
        assert.equal(ctx.parentSpanId, null);
    });
    test('los spans hijos comparten traceId y registran error', async () => {
        const raiz = trazas.nuevoContexto();
        await contexto.ejecutar(raiz, async () => {
            await trazas.span('padre', {}, async () => {
                await assert.rejects(trazas.span('hijo', { a: 1 }, async () => { throw new Error('falla'); }));
            });
        });
        const spans = trazas.recientes(raiz.traceId);
        const hijo = spans.find((s) => s.name === 'hijo');
        const padre = spans.find((s) => s.name === 'padre');
        assert.equal(hijo.parentSpanId, padre.spanId);
        assert.equal(hijo.status, 'error');
        assert.equal(padre.parentSpanId, raiz.spanId);
    });
});

describe('UT-06 Logs estructurados', () => {
    test('escribe JSON con nivel, evento, servicio y traceId del contexto', () => {
        const lineas = [];
        logger._setSalida((l) => lineas.push(l));
        process.env.LOG_LEVEL = 'info';
        const ctx = trazas.nuevoContexto();
        contexto.ejecutar(ctx, () => logger.warn('login_failed', { userId: 5 }));
        logger.debug('no_debe_aparecer');
        process.env.LOG_LEVEL = 'silent';
        assert.equal(lineas.length, 1);
        const r = JSON.parse(lineas[0]);
        assert.equal(r.level, 'warn');
        assert.equal(r.event, 'login_failed');
        assert.equal(r.service, 'onach-api');
        assert.equal(r.traceId, ctx.traceId);
        assert.equal(r.userId, 5);
    });
});

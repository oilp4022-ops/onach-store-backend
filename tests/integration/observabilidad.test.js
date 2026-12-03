// Pruebas de integración - endpoints y middleware de monitoreo
const t = require('../helpers/setup');
const { token } = require('../helpers/tokens');
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

describe('Monitoreo de la API', () => {
    let api;
    before(async () => { api = await t.iniciar(); });
    after(async () => { await api.cerrar(); delete process.env.METRICS_TOKEN; });
    beforeEach(() => t.limpiar());

    test('MON-01 cada respuesta incluye traceparent y X-Request-Id, continuando la traza entrante', async () => {
        t.setDb(async () => []);
        const entrante = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
        const r = await api.request('GET', '/api/productos', { headers: { traceparent: entrante } });
        assert.match(r.headers.get('traceparent'), /^00-0af7651916cd43dd8448eb211c80319c-[0-9a-f]{16}-01$/);
        assert.match(r.headers.get('x-request-id'), /^[0-9a-f]{12}$/);
    });

    test('MON-02 /api/metrics expone peticiones por ruta plantilla y código', async () => {
        t.setDb(async () => []);
        await api.request('GET', '/api/productos/999');
        const r = await api.request('GET', '/api/metrics');
        assert.equal(r.status, 200);
        assert.match(r.headers.get('content-type'), /text\/plain/);
        assert.match(r.text, /onach_http_requests_total\{method="GET",route="\/api\/productos\/:id",status="404"\} \d+/);
        assert.match(r.text, /onach_http_request_duration_seconds_bucket/);
    });

    test('MON-03 con METRICS_TOKEN definido, /api/metrics exige el token', async () => {
        process.env.METRICS_TOKEN = 'token-metricas';
        assert.equal((await api.request('GET', '/api/metrics')).status, 401);
        assert.equal((await api.request('GET', '/api/metrics', { headers: { Authorization: 'Bearer token-metricas' } })).status, 200);
        delete process.env.METRICS_TOKEN;
    });

    test('MON-04 /api/traces solo para administradores y devuelve los spans de una traza', async () => {
        t.setDb(async () => []);
        const r1 = await api.request('GET', '/api/productos');
        const traceId = r1.headers.get('traceparent').split('-')[1];
        assert.equal((await api.request('GET', '/api/traces', { token: token('cliente') })).status, 403);
        const r = await api.request('GET', `/api/traces?traceId=${traceId}`, { token: token('admin') });
        assert.equal(r.status, 200);
        assert.ok(r.body.some((s) => s.name === 'GET /api/productos' && s.traceId === traceId));
    });

    test('MON-05 los logins fallidos incrementan onach_logins_total{result="fallido"}', async () => {
        t.setDb(async () => []);
        await api.request('POST', '/api/login', { body: { email: 'x@test.com', password: 'Mala#1x' } });
        const r = await api.request('GET', '/api/metrics');
        assert.match(r.text, /onach_logins_total\{result="fallido"\} [1-9]/);
    });

    test('MON-06 /api/health informa entorno, versión y commit', async () => {
        t.setDb(async () => [{ 1: 1 }]);
        const r = await api.request('GET', '/api/health');
        assert.ok('env' in r.body && 'commit' in r.body && 'version' in r.body);
    });
});

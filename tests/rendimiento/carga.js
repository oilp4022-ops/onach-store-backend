// tests/rendimiento/carga.js - Prueba de carga con k6 (CP-18, RNF-05).
// Simula usuarios navegando el catálogo: listado, filtros, detalle y estado del servicio.
// Uso: k6 run -e BASE_URL=http://localhost:3006 tests/rendimiento/carga.js
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Trend } from 'k6/metrics';

const BASE = (__ENV.BASE_URL || 'http://localhost:3006').replace(/\/$/, '');
const VUS = Number(__ENV.VUS || 50);
const catalogo = new Trend('onach_catalogo_ms', true);

export const options = {
    scenarios: {
        navegacion: {
            executor: 'ramping-vus',
            stages: [
                { duration: __ENV.RAMP || '30s', target: VUS },   // subida gradual
                { duration: __ENV.HOLD || '1m', target: VUS },    // carga sostenida
                { duration: '10s', target: 0 }
            ]
        }
    },
    summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
    // Objetivos de nivel de servicio (sección 30): si no se cumplen, k6 termina con error y el pipeline falla
    thresholds: {
        http_req_duration: ['p(95)<500', 'p(99)<1500'],
        http_req_failed: ['rate<0.01'],
        checks: ['rate>0.99'],
        onach_catalogo_ms: ['p(95)<500']
    }
};

export function setup() {
    const r = http.get(`${BASE}/api/productos`);
    const ids = r.json().map((p) => p.id_producto);
    if (!ids.length) throw new Error('El catálogo está vacío');
    return { ids };
}

export default function (data) {
    group('catálogo', () => {
        const r = http.get(`${BASE}/api/productos`, { tags: { endpoint: 'GET /api/productos' } });
        catalogo.add(r.timings.duration);
        check(r, { 'catálogo 200': (x) => x.status === 200, 'catálogo con productos': (x) => x.json().length > 0 });
    });
    group('filtros', () => {
        const cat = ['playeras', 'sudaderas', 'gorras', 'shorts'][Math.floor(Math.random() * 4)];
        const r = http.get(`${BASE}/api/productos?category=${cat}&talla=M&minPrice=100&maxPrice=1000`, { tags: { endpoint: 'GET /api/productos?filtros' } });
        check(r, { 'filtros 200': (x) => x.status === 200 });
    });
    group('detalle', () => {
        const id = data.ids[Math.floor(Math.random() * data.ids.length)];
        const r = http.get(`${BASE}/api/productos/${id}`, { tags: { endpoint: 'GET /api/productos/:id' } });
        check(r, { 'detalle 200': (x) => x.status === 200, 'detalle con tallas': (x) => x.json().variantes.length > 0 });
    });
    if (Math.random() < 0.1) {
        const r = http.get(`${BASE}/api/health`, { tags: { endpoint: 'GET /api/health' } });
        check(r, { 'health 200': (x) => x.status === 200 });
    }
    sleep(Math.random() * 2 + 1); // tiempo de lectura del usuario: 1 a 3 s
}

export function handleSummary(data) {
    const m = data.metrics;
    const fila = (n, k) => (m[n] && m[n].values[k] !== undefined ? m[n].values[k].toFixed(2) : '-');
    const resumen = [
        `Prueba de carga Onach — ${BASE} — ${VUS} usuarios virtuales`,
        `Peticiones: ${m.http_reqs.values.count} (${fila('http_reqs', 'rate')} req/s)`,
        `Latencia p50/p95/p99 (ms): ${fila('http_req_duration', 'med')} / ${fila('http_req_duration', 'p(95)')} / ${fila('http_req_duration', 'p(99)')}`,
        `Tasa de error: ${(m.http_req_failed.values.rate * 100).toFixed(2)} %   Checks: ${(m.checks.values.rate * 100).toFixed(2)} %`,
        `Umbrales: ${Object.entries(data.metrics).filter(([, v]) => v.thresholds).map(([k, v]) => `${k} ${Object.values(v.thresholds).every((t) => t.ok) ? 'OK' : 'FALLÓ'}`).join(', ')}`
    ].join('\n');
    return { stdout: resumen + '\n', 'k6-resumen.json': JSON.stringify(data, null, 2), 'k6-resumen.txt': resumen + '\n' };
}

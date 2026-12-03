// observabilidad/metricas.js - Registro de métricas con exposición en formato de texto de Prometheus.
// Implementación mínima (contadores, histogramas y medidores) sin dependencias externas.
const registro = new Map();
const clave = (etiquetas) => JSON.stringify(Object.keys(etiquetas).sort().map((k) => [k, String(etiquetas[k])]));
const fmtEtiquetas = (pares) => (pares.length ? '{' + pares.map(([k, v]) => `${k}="${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',') + '}' : '');

function contador(nombre, ayuda) {
    const m = { tipo: 'counter', ayuda, series: new Map() };
    registro.set(nombre, m);
    return {
        inc(etiquetas = {}, valor = 1) {
            const k = clave(etiquetas);
            m.series.set(k, (m.series.get(k) || 0) + valor);
        },
        valor: (etiquetas = {}) => m.series.get(clave(etiquetas)) || 0
    };
}

function medidor(nombre, ayuda, leer) {
    registro.set(nombre, { tipo: 'gauge', ayuda, series: new Map(), leer });
    const m = registro.get(nombre);
    return { set(etiquetas, v) { m.series.set(clave(etiquetas), v); } };
}

function histograma(nombre, ayuda, cubetas) {
    const m = { tipo: 'histogram', ayuda, cubetas, series: new Map() };
    registro.set(nombre, m);
    return {
        observe(etiquetas, valor) {
            const k = clave(etiquetas);
            let s = m.series.get(k);
            if (!s) { s = { cuentas: cubetas.map(() => 0), suma: 0, total: 0 }; m.series.set(k, s); }
            cubetas.forEach((c, i) => { if (valor <= c) s.cuentas[i]++; });
            s.suma += valor; s.total++;
        }
    };
}

function exponer() {
    const lineas = [];
    for (const [nombre, m] of registro) {
        lineas.push(`# HELP ${nombre} ${m.ayuda}`, `# TYPE ${nombre} ${m.tipo}`);
        if (m.leer) { const v = m.leer(); lineas.push(`${nombre} ${v}`); continue; }
        for (const [k, v] of m.series) {
            const pares = JSON.parse(k);
            if (m.tipo === 'histogram') {
                m.cubetas.forEach((c, i) => lineas.push(`${nombre}_bucket${fmtEtiquetas([...pares, ['le', String(c)]])} ${v.cuentas[i]}`));
                lineas.push(`${nombre}_bucket${fmtEtiquetas([...pares, ['le', '+Inf']])} ${v.total}`);
                lineas.push(`${nombre}_sum${fmtEtiquetas(pares)} ${Number(v.suma.toFixed(6))}`);
                lineas.push(`${nombre}_count${fmtEtiquetas(pares)} ${v.total}`);
            } else {
                lineas.push(`${nombre}${fmtEtiquetas(pares)} ${v}`);
            }
        }
    }
    return lineas.join('\n') + '\n';
}

// ---- Métricas de la aplicación ----
const CUBETAS_HTTP = [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const metricas = {
    httpPeticiones: contador('onach_http_requests_total', 'Peticiones HTTP atendidas por método, ruta y código de estado'),
    httpDuracion: histograma('onach_http_request_duration_seconds', 'Duración de las peticiones HTTP en segundos', CUBETAS_HTTP),
    dbDuracion: histograma('onach_db_query_duration_seconds', 'Duración de las consultas a MySQL en segundos', [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1]),
    dbErrores: contador('onach_db_errors_total', 'Consultas a MySQL que terminaron en error'),
    logins: contador('onach_logins_total', 'Intentos de inicio de sesión por resultado'),
    pedidos: contador('onach_orders_total', 'Pedidos procesados por resultado'),
    ventas: contador('onach_orders_revenue_mxn_total', 'Importe acumulado de pedidos pagados (MXN)'),
    cambiosEstado: contador('onach_order_status_changes_total', 'Cambios de estado de pedidos por estado destino'),
    enCurso: (() => { let n = 0; medidor('onach_http_requests_in_flight', 'Peticiones en curso', () => n); return { inc: () => n++, dec: () => n-- }; })()
};
medidor('onach_process_uptime_seconds', 'Tiempo en ejecución del proceso', () => Math.round(process.uptime()));
medidor('onach_process_resident_memory_bytes', 'Memoria residente del proceso', () => process.memoryUsage().rss);
medidor('onach_nodejs_heap_used_bytes', 'Heap usado de Node.js', () => process.memoryUsage().heapUsed);
const info = medidor('onach_build_info', 'Versión desplegada (valor fijo 1)', null);
registro.get('onach_build_info').leer = undefined;
info.set({ version: process.env.APP_VERSION || require('../package.json').version, commit: (process.env.GIT_SHA || 'local').slice(0, 7), env: process.env.APP_ENV || 'local' }, 1);

module.exports = { ...metricas, exponer, _registro: registro };

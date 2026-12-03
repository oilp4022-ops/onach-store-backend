#!/usr/bin/env node
// scripts/monitor.js - Monitoreo sintético de un entorno: disponibilidad, latencia y métricas internas.
// Uso: node scripts/monitor.js <nombre> <API_URL> [FRONTEND_URL]   (METRICS_TOKEN opcional)
// Escribe una línea JSON en monitoreo.jsonl y un resumen; termina con 1 si el servicio no está disponible.
const fs = require('fs');
const [nombre, api, front] = process.argv.slice(2);
const A = api.replace(/\/$/, '');

async function medir(url, opts = {}) {
    const inicio = Date.now();
    try {
        const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(90000) });
        const cuerpo = await r.text();
        return { status: r.status, ms: Date.now() - inicio, cuerpo };
    } catch (e) { return { status: 0, ms: Date.now() - inicio, error: e.message }; }
}

function metrica(texto, nombreMetrica) {
    let total = 0;
    for (const l of texto.split('\n')) if (l.startsWith(nombreMetrica)) total += Number(l.split(' ').pop()) || 0;
    return total;
}

(async () => {
    const salud = await medir(`${A}/api/health`);
    const catalogo = await medir(`${A}/api/productos`);
    const frente = front ? await medir(front) : null;
    let s = {}; try { s = JSON.parse(salud.cuerpo); } catch { /* no JSON */ }
    const h = process.env.METRICS_TOKEN ? { Authorization: `Bearer ${process.env.METRICS_TOKEN}` } : {};
    const met = await medir(`${A}/api/metrics`, { headers: h });
    const m = met.status === 200 ? met.cuerpo : '';
    const peticiones = metrica(m, 'onach_http_requests_total');
    const errores5xx = m.split('\n').filter((l) => /^onach_http_requests_total\{.*status="5\d\d"/.test(l)).reduce((a, l) => a + Number(l.split(' ').pop()), 0);
    const registro = {
        ts: new Date().toISOString(), entorno: nombre,
        disponible: salud.status === 200 && s.database === 'up',
        health: { status: salud.status, ms: salud.ms, database: s.database, version: s.version, commit: s.commit },
        catalogo: { status: catalogo.status, ms: catalogo.ms },
        frontend: frente ? { status: frente.status, ms: frente.ms } : undefined,
        api: { uptime_s: metrica(m, 'onach_process_uptime_seconds'), peticiones, errores_5xx: errores5xx,
               tasa_error_5xx: peticiones ? +(errores5xx / peticiones * 100).toFixed(3) : 0,
               memoria_mb: +(metrica(m, 'onach_process_resident_memory_bytes') / 1048576).toFixed(1),
               pedidos_pagados: metrica(m, 'onach_orders_total{result="pagado"}'), logins_fallidos: metrica(m, 'onach_logins_total{result="fallido"}') }
    };
    fs.appendFileSync('monitoreo.jsonl', JSON.stringify(registro) + '\n');
    console.log(JSON.stringify(registro, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) {
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### ${nombre}: ${registro.disponible ? '🟢 disponible' : '🔴 NO disponible'}\n| Indicador | Valor |\n|---|---|\n` +
            `| /api/health | HTTP ${salud.status} en ${salud.ms} ms (BD ${s.database || '-'}) |\n| Catálogo | HTTP ${catalogo.status} en ${catalogo.ms} ms |\n` +
            (frente ? `| Frontend | HTTP ${frente.status} en ${frente.ms} ms |\n` : '') +
            `| Versión desplegada | ${s.version || '-'} (${s.commit || '-'}) |\n| Peticiones atendidas / errores 5xx | ${peticiones} / ${errores5xx} (${registro.api.tasa_error_5xx} %) |\n| Memoria | ${registro.api.memoria_mb} MB |\n`);
    }
    process.exit(registro.disponible ? 0 : 1);
})();

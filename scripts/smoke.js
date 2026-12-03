#!/usr/bin/env node
// scripts/smoke.js - Pruebas de humo de un entorno desplegado (pruebas, preproducción o producción).
// Uso: node scripts/smoke.js <API_URL> [FRONTEND_URL] [COMMIT_ESPERADO]
// Termina con código 1 si alguna verificación falla.
const [api, front, commit] = process.argv.slice(2);
if (!api) { console.error('Uso: node scripts/smoke.js <API_URL> [FRONTEND_URL] [COMMIT]'); process.exit(2); }
const resultados = [];
async function verificar(nombre, fn) {
    const inicio = Date.now();
    try { const detalle = await fn(); resultados.push({ nombre, ok: true, ms: Date.now() - inicio, detalle }); }
    catch (e) { resultados.push({ nombre, ok: false, ms: Date.now() - inicio, detalle: e.message }); }
}
const get = async (url, opts) => { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(60000) }); return { r, texto: await r.text() }; };
const esperar = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
    const A = api.replace(/\/$/, '');
    await verificar('SM-01 /api/health responde 200 con BD disponible', async () => {
        const { r, texto } = await get(`${A}/api/health`); const j = JSON.parse(texto);
        esperar(r.status === 200 && j.database === 'up', `HTTP ${r.status} ${texto}`);
        if (commit) esperar(j.commit === commit.slice(0, 7), `commit desplegado ${j.commit}, esperado ${commit.slice(0, 7)}`);
        return `v${j.version} ${j.env} ${j.commit} (${j.responseTimeMs} ms BD)`;
    });
    await verificar('SM-02 catálogo con productos', async () => {
        const { r, texto } = await get(`${A}/api/productos`); const j = JSON.parse(texto);
        esperar(r.status === 200 && Array.isArray(j) && j.length > 0, `HTTP ${r.status}, ${Array.isArray(j) ? j.length : 0} productos`);
        return `${j.length} productos`;
    });
    await verificar('SM-03 detalle con variantes', async () => {
        const lista = JSON.parse((await get(`${A}/api/productos`)).texto);
        const { r, texto } = await get(`${A}/api/productos/${lista[0].id_producto}`); const j = JSON.parse(texto);
        esperar(r.status === 200 && j.variantes.length > 0, `HTTP ${r.status}`);
        return `${j.producto.nombre}: ${j.variantes.length} tallas`;
    });
    await verificar('SM-04 ruta protegida rechaza sin token (401)', async () => {
        const { r } = await get(`${A}/api/usuarios`); esperar(r.status === 401, `HTTP ${r.status}`); return '401';
    });
    await verificar('SM-05 trazabilidad: la respuesta incluye traceparent', async () => {
        const { r } = await get(`${A}/api/productos`); const tp = r.headers.get('traceparent');
        esperar(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/.test(tp || ''), `traceparent=${tp}`); return tp;
    });
    if (front) {
        const F = front.replace(/\/$/, '');
        await verificar('SM-06 frontend publicado (index.html)', async () => {
            const { r, texto } = await get(`${F}/`); esperar(r.status === 200 && texto.includes('js/config.js'), `HTTP ${r.status}`); return 'HTTP 200';
        });
        await verificar('SM-07 frontend apunta a la API de este entorno', async () => {
            const { texto } = await get(`${F}/js/config.js`); esperar(texto.includes(A), 'config.js no contiene la URL de la API'); return A;
        });
        await verificar('SM-08 CORS permite el origen del frontend', async () => {
            const { r } = await get(`${A}/api/login`, { method: 'OPTIONS', headers: { Origin: F, 'Access-Control-Request-Method': 'POST' } });
            esperar(r.headers.get('access-control-allow-origin') === F, `allow-origin=${r.headers.get('access-control-allow-origin')}`); return F;
        });
    }
    for (const x of resultados) console.log(`${x.ok ? '✔' : '✖'} ${x.nombre} — ${x.detalle} (${x.ms} ms)`);
    const fallos = resultados.filter((x) => !x.ok).length;
    console.log(`\n${resultados.length - fallos} de ${resultados.length} pruebas de humo aprobadas en ${A}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
        require('fs').appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### Pruebas de humo — ${A}\n| Prueba | Resultado | ms |\n|---|---|---|\n` + resultados.map((x) => `| ${x.nombre} | ${x.ok ? '✅' : '❌'} ${x.detalle} | ${x.ms} |`).join('\n') + '\n');
    }
    process.exit(fallos ? 1 : 0);
})();

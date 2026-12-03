#!/usr/bin/env node
// scripts/esperar-despliegue.js - Espera a que el entorno sirva el commit recién desplegado.
// Uso: node scripts/esperar-despliegue.js <API_URL> <COMMIT> [minutos=12]
const [api, commit, minutos = '12'] = process.argv.slice(2);
const limite = Date.now() + Number(minutos) * 60000;
(async () => {
    let ultimo = '';
    while (Date.now() < limite) {
        try {
            const r = await fetch(`${api.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(60000) });
            const j = await r.json();
            ultimo = `HTTP ${r.status} commit=${j.commit} db=${j.database}`;
            if (j.commit === commit.slice(0, 7) && r.status === 200) { console.log(`✔ Desplegado: ${ultimo}`); process.exit(0); }
        } catch (e) { ultimo = e.message; }
        console.log(`… esperando ${commit.slice(0, 7)} (${ultimo})`);
        await new Promise((r) => setTimeout(r, 15000));
    }
    console.error(`✖ Tiempo agotado; último estado: ${ultimo}`); process.exit(1);
})();

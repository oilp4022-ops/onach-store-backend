#!/usr/bin/env node
// scripts/migrar-bd.js - Genera la base de datos de un entorno de liberación.
// Aplica database/schema.sql y database/seed.sql; con SEED_DEMO=true agrega los usuarios
// de demostración (solo pruebas). Usa las mismas variables de entorno que la API.
//   node scripts/migrar-bd.js            -> esquema + catálogo
//   SEED_DEMO=true node scripts/migrar-bd.js
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const Database = require('../database');

(async () => {
    const cfg = Database.configuracion();
    const inicio = Date.now();
    const intentos = parseInt(process.env.DB_WAIT_RETRIES, 10) || 30;
    let conn;
    for (let i = 1; i <= intentos; i++) {
        try {
            // Se conecta sin base para poder crearla (un mismo servidor aloja preproducción y producción)
            conn = await mysql.createConnection({ ...cfg, database: undefined, multipleStatements: true });
            break;
        } catch (err) {
            if (i === intentos) throw err;
            console.log(`Esperando la base de datos (${i}/${intentos}): ${err.code || err.message}`);
            await new Promise((r) => setTimeout(r, 2000));
        }
    }
    if (!/^[A-Za-z0-9_]+$/.test(cfg.database)) throw new Error(`Nombre de base inválido: ${cfg.database}`);
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci`);
    await conn.query(`USE \`${cfg.database}\``);
    const archivos = ['schema.sql', 'seed.sql'];
    if (String(process.env.SEED_DEMO).toLowerCase() === 'true') {
        if ((process.env.APP_ENV || '').startsWith('prod')) throw new Error('SEED_DEMO no está permitido en producción');
        archivos.push('seed-demo.sql');
    }
    for (const f of archivos) {
        await conn.query(fs.readFileSync(path.join(__dirname, '..', 'database', f), 'utf8'));
        console.log(`✔ ${f} aplicado`);
    }
    const [[{ productos }]] = await conn.query('SELECT COUNT(*) AS productos FROM productos');
    const [[{ variantes }]] = await conn.query('SELECT COUNT(*) AS variantes FROM variantes_producto');
    const [tablas] = await conn.query('SHOW TABLES');
    console.log(`Base ${cfg.database} en ${cfg.host}: ${tablas.length} tablas, ${productos} productos, ${variantes} variantes (${Date.now() - inicio} ms)`);
    await conn.end();
})().catch((err) => { console.error('✖ Migración fallida:', err.message); process.exit(1); });

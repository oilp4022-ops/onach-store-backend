// tests/entorno/api-entorno.test.js - Pruebas en el ENTORNO DE LIBERACIÓN (API + MySQL reales en Docker).
// A diferencia de tests/integration, aquí no hay dobles: se usa la imagen publicada, el esquema real y
// los datos semilla. El código MFA se lee de la BD porque el entorno no envía correos (EMAIL_TRANSPORT=log).
// Uso: BASE_URL=http://localhost:3006 DB_HOST=127.0.0.1 DB_PORT=3307 DB_PASSWORD=onach_pruebas node --test tests/entorno/
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');

const BASE = (process.env.BASE_URL || 'http://localhost:3006').replace(/\/$/, '');
const PASS = 'Tienda#Ur8x';
let db;

async function api(method, ruta, { body, token } = {}) {
    const h = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    const r = await fetch(BASE + ruta, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const txt = await r.text();
    let json = null; try { json = JSON.parse(txt); } catch { /* texto */ }
    return { status: r.status, body: json, text: txt, headers: r.headers };
}

// El limitador de login permite 5 intentos por IP cada 15 min (login y MFA cuentan): se inicia sesión
// una sola vez por usuario (4 peticiones en total) y se reutiliza el token.
const sesiones = {};
async function iniciarSesion(email) {
    if (sesiones[email]) return sesiones[email];
    const l = await api('POST', '/api/login', { body: { email, password: PASS } });
    assert.equal(l.status, 200, l.text);
    const [[fila]] = await db.query('SELECT codigo_secreto FROM mfa_codes WHERE id_cliente = ? AND usado = FALSE ORDER BY id_mfa DESC LIMIT 1', [l.body.userId]);
    const m = await api('POST', '/api/verify-mfa', { body: { userId: l.body.userId, mfaCode: fila.codigo_secreto } });
    assert.equal(m.status, 200, m.text);
    sesiones[email] = { token: m.body.token, userId: l.body.userId };
    return sesiones[email];
}

describe('Entorno de liberación: API + MySQL reales', () => {
    before(async () => {
        db = await mysql.createConnection({
            host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3307),
            user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || 'onach_pruebas', database: process.env.DB_NAME || 'onachus'
        });
    });
    after(async () => { await db.end(); });

    test('ENV-01 el esquema tiene las 13 tablas y el catálogo semilla', async () => {
        const [tablas] = await db.query('SHOW TABLES');
        assert.equal(tablas.length, 13);
        const r = await api('GET', '/api/productos');
        assert.equal(r.status, 200);
        assert.equal(r.body.length, 12);
    });

    test('ENV-02 /api/health reporta la BD disponible, el entorno y el commit de la imagen', async () => {
        const r = await api('GET', '/api/health');
        assert.equal(r.status, 200);
        assert.equal(r.body.database, 'up');
        assert.equal(r.body.env, 'pruebas');
        if (process.env.GIT_SHA) assert.equal(r.body.commit, process.env.GIT_SHA.slice(0, 7));
    });

    test('ENV-03 filtros con JOIN real: talla XG solo trae productos con existencias', async () => {
        const r = await api('GET', '/api/productos?talla=XG&category=gorras');
        assert.equal(r.status, 200);
        assert.ok(r.body.length > 0 && r.body.every((p) => p.categoria === 'gorras'));
    });

    test('ENV-04 (CP-03) inicio de sesión real con MFA y JWT', async () => {
        const s = await iniciarSesion('cliente@onach.test');
        assert.ok(s.token.split('.').length === 3);
    });

    test('ENV-05 (CP-08/09) carrito y checkout real: crea pedido y descuenta inventario en MySQL', async () => {
        const { token, userId } = await iniciarSesion('cliente@onach.test');
        const [[v]] = await db.query("SELECT v.id_variante, v.stock FROM variantes_producto v JOIN productos p USING (id_producto) WHERE p.nombre = 'Sudadera BoneFish Black' AND v.talla = 'M'");
        await db.query('DELETE FROM carrito WHERE id_cliente = ?', [userId]);
        assert.equal((await api('POST', '/api/cart', { token, body: { variantId: v.id_variante, quantity: 2 } })).status, 200);
        const r = await api('POST', '/api/orders', { token });
        assert.equal(r.status, 201, r.text);
        assert.equal(r.body.pedido.total, 1798);
        const [[despues]] = await db.query('SELECT stock FROM variantes_producto WHERE id_variante = ?', [v.id_variante]);
        assert.equal(despues.stock, v.stock - 2);
        const [[carrito]] = await db.query('SELECT COUNT(*) AS n FROM carrito WHERE id_cliente = ?', [userId]);
        assert.equal(carrito.n, 0);
    });

    test('ENV-06 (CP-10) existencias insuficientes: 409 y la BD no cambia (ROLLBACK real)', async () => {
        const { token, userId } = await iniciarSesion('cliente@onach.test');
        const [[v]] = await db.query("SELECT v.id_variante, v.stock FROM variantes_producto v JOIN productos p USING (id_producto) WHERE p.nombre = 'Gorra Sullen Yellow' AND v.talla = 'XG'");
        const [[antes]] = await db.query('SELECT COUNT(*) AS n FROM pedidos');
        await db.query('DELETE FROM carrito WHERE id_cliente = ?', [userId]);
        await api('POST', '/api/cart', { token, body: { variantId: v.id_variante, quantity: v.stock + 2 } });
        const r = await api('POST', '/api/orders', { token });
        assert.equal(r.status, 409);
        assert.match(r.body.error, /Existencias insuficientes para Gorra Sullen Yellow talla XG/);
        const [[desp]] = await db.query('SELECT COUNT(*) AS n FROM pedidos');
        const [[stock]] = await db.query('SELECT stock FROM variantes_producto WHERE id_variante = ?', [v.id_variante]);
        assert.equal(desp.n, antes.n);
        assert.equal(stock.stock, v.stock);
    });

    test('ENV-07 (CP-11) historial del cliente con el pedido creado', async () => {
        const { token } = await iniciarSesion('cliente@onach.test');
        const r = await api('GET', '/api/orders', { token });
        assert.equal(r.status, 200);
        assert.ok(r.body.length >= 1);
        assert.match(r.body[0].folio, /^ONC-\d{6}$/);
    });

    test('ENV-10 (CP-14) el administrador envía el pedido y cancela otro: el inventario se restituye en MySQL', async () => {
        const cli = await iniciarSesion('cliente@onach.test');
        const adm = await iniciarSesion('admin@onach.test');
        const lista = await api('GET', '/api/admin/orders', { token: adm.token });
        assert.equal(lista.status, 200);
        const pagado = lista.body.find((p) => p.estado === 'pagado');
        assert.ok(pagado, 'existe el pedido creado en ENV-05');
        const env = await api('PATCH', `/api/admin/orders/${pagado.id}/estado`, { token: adm.token, body: { estado: 'enviado' } });
        assert.equal(env.status, 200);
        const inv = await api('PATCH', `/api/admin/orders/${pagado.id}/estado`, { token: adm.token, body: { estado: 'pagado' } });
        assert.equal(inv.status, 409);

        const [[v]] = await db.query("SELECT v.id_variante, v.stock FROM variantes_producto v JOIN productos p USING (id_producto) WHERE p.nombre = 'Short Sullen Jeans' AND v.talla = 'M'");
        await api('POST', '/api/cart', { token: cli.token, body: { variantId: v.id_variante, quantity: 2 } });
        const compra = await api('POST', '/api/orders', { token: cli.token });
        assert.equal(compra.status, 201, JSON.stringify(compra.body));
        const [[tras]] = await db.query('SELECT stock FROM variantes_producto WHERE id_variante = ?', [v.id_variante]);
        assert.equal(tras.stock, v.stock - 2);
        const can = await api('PATCH', `/api/admin/orders/${compra.body.pedido.id}/estado`, { token: adm.token, body: { estado: 'cancelado' } });
        assert.equal(can.status, 200);
        const [[fin]] = await db.query('SELECT stock FROM variantes_producto WHERE id_variante = ?', [v.id_variante]);
        assert.equal(fin.stock, v.stock, 'cancelar devuelve las 2 piezas');
        const [[aud]] = await db.query("SELECT COUNT(*) AS n FROM audit_logs WHERE ruta LIKE '/api/admin/orders/%'");
        assert.ok(aud.n >= 3, 'cada cambio de estado queda en la bitácora');
    });

    test('ENV-08 (CP-12/15) el administrador crea un producto; el cliente recibe 403', async () => {
        const admin = await iniciarSesion('admin@onach.test');
        const cliente = await iniciarSesion('cliente@onach.test');
        const nuevo = { nombre: 'Playera Prueba Entorno', precio: 350, categoria: 'playeras', imagen_url: 'imagenes/SullenBlack.jpg' };
        assert.equal((await api('POST', '/api/products', { token: cliente.token, body: nuevo })).status, 403);
        const r = await api('POST', '/api/products', { token: admin.token, body: nuevo });
        assert.equal(r.status, 201, r.text);
        const [[n]] = await db.query("SELECT COUNT(*) AS n FROM variantes_producto v JOIN productos p USING (id_producto) WHERE p.nombre = 'Playera Prueba Entorno'");
        assert.equal(n.n, 4);
    });

    test('ENV-09 monitoreo: métricas de pedidos y traza completa del checkout disponibles', async () => {
        const admin = await iniciarSesion('admin@onach.test');
        const m = await api('GET', '/api/metrics');
        assert.match(m.text, /onach_orders_total\{result="pagado"\} [1-9]/);
        assert.match(m.text, /onach_db_query_duration_seconds_count\{operation="SELECT"\} [1-9]/);
        const spans = (await api('GET', '/api/traces', { token: admin.token })).body;
        const checkout = spans.filter((s) => s.name === 'checkout');
        assert.ok(checkout.length >= 1);
        const hijos = spans.filter((s) => s.traceId === checkout[0].traceId && s.name.startsWith('checkout.'));
        assert.ok(hijos.length >= 5);
    });
});

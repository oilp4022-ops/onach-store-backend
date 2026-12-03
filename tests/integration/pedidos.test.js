// Pruebas de integración - Checkout y pedidos (RF-09, RF-10) - CP-09, CP-10, CP-11
const t = require('../helpers/setup');
const { token } = require('../helpers/tokens');
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const CARRITO = [
    { id_variante: 5, cantidad: 2, stock: 4, talla: 'M', nombre: 'Sudadera BoneFish Black', precio: '899.00' },
    { id_variante: 9, cantidad: 1, stock: 1, talla: 'G', nombre: 'Gorra Sullen Yellow', precio: '399.00' }
];

function bdCheckout(carrito, { stockAlActualizar } = {}) {
    return async (sql, params) => {
        if (sql.includes('FROM carrito c') && sql.includes('FOR UPDATE')) return carrito;
        if (sql.startsWith('INSERT INTO pedidos')) return { insertId: 501 };
        if (sql.startsWith('INSERT INTO detalle_pedido')) return { insertId: 1 };
        if (sql.startsWith('UPDATE variantes_producto')) return { affectedRows: stockAlActualizar === 0 ? 0 : 1 };
        if (sql.startsWith('DELETE FROM carrito')) return { affectedRows: carrito.length };
        return [];
    };
}

describe('Checkout y pedidos', () => {
    let api;
    before(async () => { api = await t.iniciar(); });
    after(async () => { await api.cerrar(); });
    beforeEach(() => t.limpiar());

    test('CP-09 checkout exitoso: 201, total calculado en servidor, detalle, inventario y carrito en una transacción', async () => {
        t.setDb(bdCheckout(CARRITO));
        const r = await api.request('POST', '/api/orders', { token: token('cliente', 42), body: { total: 1 } });
        assert.equal(r.status, 201, r.text);
        assert.equal(r.body.pedido.total, 2197);        // 2 × 899 + 399; el total enviado por el cliente se ignora
        const sqls = t.consultas.map((q) => q.sql.split(' ').slice(0, 3).join(' '));
        assert.equal(sqls[0], 'BEGIN');
        assert.equal(sqls.at(-1), 'COMMIT');
        assert.equal(t.consultas.filter((q) => q.sql.startsWith('INSERT INTO detalle_pedido')).length, 2);
        const desc = t.consultas.filter((q) => q.sql.startsWith('UPDATE variantes_producto'));
        assert.deepEqual(desc.map((q) => q.params), [[2, 5, 2], [1, 9, 1]]);
        assert.ok(t.consultas.some((q) => q.sql.startsWith('DELETE FROM carrito') && q.params[0] === 42));
    });

    test('CP-10 existencias insuficientes: 409 con el producto y lo disponible; ROLLBACK sin crear pedido', async () => {
        t.setDb(bdCheckout([{ ...CARRITO[1], cantidad: 2 }]));
        const r = await api.request('POST', '/api/orders', { token: token('cliente', 42) });
        assert.equal(r.status, 409);
        assert.equal(r.body.error, 'Existencias insuficientes para Gorra Sullen Yellow talla G (disponibles: 1).');
        assert.ok(!t.consultas.some((q) => q.sql.startsWith('INSERT INTO pedidos')));
        assert.equal(t.consultas.at(-1).sql, 'ROLLBACK');
    });

    test('CP-10b compra concurrente: si el stock cambió al descontar, se revierte todo (409)', async () => {
        t.setDb(bdCheckout(CARRITO, { stockAlActualizar: 0 }));
        const r = await api.request('POST', '/api/orders', { token: token('cliente', 42) });
        assert.equal(r.status, 409);
        assert.equal(t.consultas.at(-1).sql, 'ROLLBACK');
    });

    test('checkout con carrito vacío: 400', async () => {
        t.setDb(bdCheckout([]));
        const r = await api.request('POST', '/api/orders', { token: token('cliente', 42) });
        assert.equal(r.status, 400);
    });

    test('checkout sin sesión: 401', async () => {
        const r = await api.request('POST', '/api/orders');
        assert.equal(r.status, 401);
    });

    test('CP-11 historial: solo pedidos del cliente, agrupados con folio y artículos', async () => {
        t.setDb(async () => [
            { id_pedido: 7, total: '1798.00', estado: 'pagado', fecha_pedido: '2026-12-01', cantidad: 2, precio_unitario: '899.00', talla: 'M', nombre: 'Sudadera' },
            { id_pedido: 3, total: '399.00', estado: 'enviado', fecha_pedido: '2026-11-20', cantidad: 1, precio_unitario: '399.00', talla: 'G', nombre: 'Gorra' }
        ]);
        const r = await api.request('GET', '/api/orders', { token: token('cliente', 42) });
        assert.equal(r.status, 200);
        assert.equal(r.body.length, 2);
        assert.equal(r.body[0].folio, 'ONC-000007');
        assert.equal(r.body[1].estado, 'enviado');
        assert.deepEqual(t.consultas[0].params, [42]);
    });

    test('TR-01 la traza del checkout contiene los 5 pasos como spans hijos', async () => {
        t.setDb(bdCheckout(CARRITO));
        const r = await api.request('POST', '/api/orders', { token: token('cliente', 42) });
        const traceId = r.headers.get('traceparent').split('-')[1];
        const spans = (await api.request('GET', `/api/traces?traceId=${traceId}`, { token: token('admin') })).body;
        const nombres = spans.map((s) => s.name);
        for (const n of ['checkout', 'checkout.leer_carrito', 'checkout.validar_existencias', 'checkout.crear_pedido', 'checkout.descontar_inventario', 'checkout.vaciar_carrito', 'POST /api/orders']) {
            assert.ok(nombres.includes(n), `falta el span ${n}`);
        }
        const raiz = spans.find((s) => s.name === 'checkout');
        assert.ok(spans.filter((s) => s.name.startsWith('checkout.')).every((s) => s.parentSpanId === raiz.spanId));
    });
});

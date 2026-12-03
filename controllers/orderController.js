// controllers/orderController.js - Checkout y pedidos (RF-09, RF-10)
// El checkout se ejecuta en una transacción: bloquea las variantes del carrito (FOR UPDATE),
// valida existencias, crea el pedido con su detalle, descuenta inventario y vacía el carrito.
// Cada paso es un span de la traza "checkout" para poder medir dónde se consume el tiempo.
const Database = require('../database');
const { span } = require('../observabilidad/trazas');
const logger = require('../observabilidad/logger');
const metricas = require('../observabilidad/metricas');

const db = Database.getInstance();

class ExistenciasInsuficientes extends Error {
    constructor(item) {
        super(`Existencias insuficientes para ${item.nombre} talla ${item.talla} (disponibles: ${item.stock}).`);
        this.item = item;
    }
}

const placeOrder = async (req, res) => {
    const idCliente = req.user.id;
    try {
        const pedido = await span('checkout', { 'user.id': idCliente }, () => db.transaction(async (tx) => {
            const items = await span('checkout.leer_carrito', {}, () => tx.query(
                `SELECT c.id_variante, c.cantidad, v.stock, v.talla, p.nombre, p.precio
                   FROM carrito c
                   JOIN variantes_producto v ON v.id_variante = c.id_variante
                   JOIN productos p ON p.id_producto = v.id_producto
                  WHERE c.id_cliente = ?
                  FOR UPDATE`, [idCliente]));
            if (!items.length) return null;

            await span('checkout.validar_existencias', { items: items.length }, async () => {
                const faltante = items.find((i) => Number(i.cantidad) > Number(i.stock));
                if (faltante) throw new ExistenciasInsuficientes(faltante);
            });

            const total = items.reduce((s, i) => s + Number(i.precio) * Number(i.cantidad), 0);
            const idPedido = await span('checkout.crear_pedido', { total }, async () => {
                const r = await tx.query('INSERT INTO pedidos (id_cliente, total, estado) VALUES (?, ?, ?)', [idCliente, total, 'pagado']);
                for (const i of items) {
                    await tx.query('INSERT INTO detalle_pedido (id_pedido, id_variante, cantidad, precio_unitario) VALUES (?, ?, ?, ?)',
                        [r.insertId, i.id_variante, i.cantidad, i.precio]);
                }
                return r.insertId;
            });

            await span('checkout.descontar_inventario', { items: items.length }, async () => {
                for (const i of items) {
                    const r = await tx.query('UPDATE variantes_producto SET stock = stock - ? WHERE id_variante = ? AND stock >= ?',
                        [i.cantidad, i.id_variante, i.cantidad]);
                    if (r.affectedRows !== 1) throw new ExistenciasInsuficientes(i);
                }
            });

            await span('checkout.vaciar_carrito', {}, () => tx.query('DELETE FROM carrito WHERE id_cliente = ?', [idCliente]));
            return { id: idPedido, total, articulos: items.reduce((s, i) => s + Number(i.cantidad), 0) };
        }));

        if (!pedido) {
            metricas.pedidos.inc({ result: 'carrito_vacio' });
            return res.status(400).json({ error: 'Tu carrito está vacío.' });
        }
        metricas.pedidos.inc({ result: 'pagado' });
        metricas.ventas.inc({}, pedido.total);
        logger.info('order_created', { orderId: pedido.id, userId: idCliente, total: pedido.total, items: pedido.articulos });
        return res.status(201).json({ message: 'Pedido procesado correctamente', pedido });
    } catch (err) {
        if (err instanceof ExistenciasInsuficientes) {
            metricas.pedidos.inc({ result: 'sin_existencias' });
            logger.warn('order_rejected_stock', { userId: idCliente, variantId: err.item.id_variante, requested: Number(err.item.cantidad), available: Number(err.item.stock) });
            return res.status(409).json({ error: err.message });
        }
        metricas.pedidos.inc({ result: 'error' });
        logger.error('order_error', { userId: idCliente, err });
        return res.status(500).json({ error: 'Error al procesar el pedido' });
    }
};

const getMyOrders = async (req, res) => {
    try {
        const filas = await db.query(
            `SELECT p.id_pedido, p.total, p.estado, p.fecha_pedido, d.cantidad, d.precio_unitario, v.talla, pr.nombre
               FROM pedidos p
               JOIN detalle_pedido d ON d.id_pedido = p.id_pedido
               JOIN variantes_producto v ON v.id_variante = d.id_variante
               JOIN productos pr ON pr.id_producto = v.id_producto
              WHERE p.id_cliente = ?
              ORDER BY p.fecha_pedido DESC, p.id_pedido DESC`, [req.user.id]);
        const pedidos = [];
        for (const f of filas) {
            let p = pedidos.find((x) => x.id === f.id_pedido);
            if (!p) { p = { id: f.id_pedido, folio: `ONC-${String(f.id_pedido).padStart(6, '0')}`, total: Number(f.total), estado: f.estado, fecha: f.fecha_pedido, articulos: [] }; pedidos.push(p); }
            p.articulos.push({ nombre: f.nombre, talla: f.talla, cantidad: f.cantidad, precio: Number(f.precio_unitario) });
        }
        res.json(pedidos);
    } catch (err) {
        logger.error('orders_list_error', { userId: req.user.id, err });
        res.status(500).json({ error: 'Error al consultar los pedidos' });
    }
};

module.exports = { placeOrder, getMyOrders };

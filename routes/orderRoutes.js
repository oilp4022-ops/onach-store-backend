const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');
const auditLogger = require('../middlewares/auditMiddleware');

router.post('/orders', authenticateToken, orderController.placeOrder);   // RF-09 checkout
router.get('/orders', authenticateToken, orderController.getMyOrders);   // RF-10 historial

// RF-13 gestión de pedidos (solo administración; cada cambio queda en la bitácora de auditoría)
router.get('/admin/orders', authenticateToken, authorizeRoles('admin', 'superadmin'), orderController.listAllOrders);
router.patch('/admin/orders/:id/estado', authenticateToken, authorizeRoles('admin', 'superadmin'), auditLogger, orderController.updateOrderStatus);

module.exports = router;

const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { authenticateToken } = require('../middlewares/authMiddleware');

router.post('/orders', authenticateToken, orderController.placeOrder);   // RF-09 checkout
router.get('/orders', authenticateToken, orderController.getMyOrders);   // RF-10 historial

module.exports = router;

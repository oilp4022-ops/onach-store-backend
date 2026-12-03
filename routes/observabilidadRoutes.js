// routes/observabilidadRoutes.js - Endpoints de monitoreo
//   GET /api/metrics          métricas en formato Prometheus (protegido con METRICS_TOKEN si está definido)
//   GET /api/traces[?traceId] spans recientes (solo administradores)
const express = require('express');
const metricas = require('../observabilidad/metricas');
const trazas = require('../observabilidad/trazas');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/metrics', (req, res) => {
    const token = process.env.METRICS_TOKEN;
    if (token && req.headers.authorization !== `Bearer ${token}`) {
        return res.status(401).json({ error: 'Token de métricas requerido.' });
    }
    res.type('text/plain; version=0.0.4').send(metricas.exponer());
});

router.get('/traces', authenticateToken, authorizeRoles('admin', 'superadmin'), (req, res) => {
    res.json(trazas.recientes(req.query.traceId));
});

module.exports = router;

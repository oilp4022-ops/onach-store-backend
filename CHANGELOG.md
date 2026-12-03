# Changelog — Onach Urban Store

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [SemVer](https://semver.org/lang/es/).

## [Sin liberar]

## [1.1.0] — 2026-12-03 · Plan de mejora (Unidad III)

### Agregado
- Gestión de pedidos para administración (RF-13, CP-14): `GET /api/admin/orders` y `PATCH /api/admin/orders/:id/estado` con transiciones válidas (pagado → enviado → entregado, cancelación con devolución de inventario), auditoría, log `order_status_changed` y métrica `onach_order_status_changes_total`; sección «Gestión de Pedidos» en el panel.
- Prueba de rendimiento con k6 contra preproducción (`rendimiento.yml`), semanal y antes de cada versión.

## [1.0.0] — 2026-12-03 · Unidad III (liberación, despliegue y monitoreo)

### Agregado
- Pipeline de liberación y despliegue continuo (`.github/workflows/cd.yml`): imagen Docker inmutable en GHCR → entorno de pruebas efímero (MySQL 8 real) → preproducción automática desde `develop` → producción con etiqueta `vX.Y.Z` y aprobación manual → rollback por etiqueta de imagen.
- Entornos de preproducción y producción en Render (imagen Docker) + TiDB Cloud (MySQL compatible, TLS) + Netlify; definidos como código en `render.yaml` y `netlify.toml`.
- Scripts de entorno: `generar-entorno.sh`, `migrar-bd.js`, `pruebas-entorno.sh`, `smoke.js`, `esperar-despliegue.js`, `desplegar-render.sh`, `desplegar-netlify.sh`, `empaquetar-frontend.sh`.
- Esquema completo de base de datos (13 tablas), catálogo semilla y usuarios demo solo para pruebas.
- Observabilidad sin dependencias: métricas Prometheus en `/api/metrics`, logs JSON con `traceId`, trazas W3C `traceparent` en `/api/traces`.
- Checkout transaccional con validación de existencias, historial "Mis pedidos" y traza `checkout` con 5 spans.
- Monitor sintético programado cada 15 min (`monitor.yml`), prueba de carga k6 con umbrales de SLO y auditoría Lighthouse en preproducción.
- Configuración del frontend por entorno (`js/config.js`).

### Corregido
- Las tarjetas de producto del inicio leían `image` y la API devuelve `imagen_url` (imágenes rotas). Detectado por E2E-02.
- Accesibilidad (Lighthouse 0.71 en inicio): nombres accesibles en botones y enlaces de iconos, contraste AA del botón "Comprar Ahora" (3.39:1 → 5.87:1) y tamaño mínimo de objetivos táctiles.
- `recuperar.html` apuntaba a `localhost`; ahora usa la API del entorno.

## [0.2.1] — 2026-11-04 · Hotfix

### Corregido
- Fallo intermitente del test runner ("Unable to deserialize cloned data") causado por `console.log` en stdout durante las pruebas: 7 de 20 ejecuciones fallaban; después de la corrección, 20 de 20 aprueban.

## [0.2.0] — 2026-11-04 · Unidad II (Sprint 2)

### Agregado
- Endpoint `GET /api/health` con estado de la API y de la base de datos (RF-16).
- CRUD de usuarios y roles con RBAC; maestro/detalle de variantes de producto.
- Registro con aviso de privacidad, reCAPTCHA, activación por correo, MFA, refresh tokens y recuperación de contraseña.
- Pruebas unitarias e integración (`node:test`, 46 pruebas) con cobertura mínima de 60 % de líneas.
- Pruebas E2E del frontend con Playwright (5 escenarios).
- Validaciones automáticas (`npm run validar`) y pipeline local (`npm run ci:local`).
- Pipeline de GitHub Actions: validaciones → pruebas API y E2E → build Docker y prueba de humo → notificación.
- `.env.example`, `Dockerfile`, `docker-compose.yml`, plantilla de Pull Request.

### Corregido
- Credenciales de correo escritas en el código → variables de entorno.
- Login revelaba si el correo existía (CP-04) → mensaje genérico.
- 14 recursos con 404 en servidores Linux (`Js/` → `js/`, `script.js` inexistente, ruta del logo).
- Desplazamiento horizontal en móviles de 375 px (index, login, catálogo).

### Eliminado
- `node_modules/` y `server/node_modules/` del control de versiones (1,919 archivos).

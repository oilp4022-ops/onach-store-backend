-- Onach Urban Store - Usuarios de demostración
-- SOLO para los entornos de pruebas y preproducción. NUNCA en producción.
-- Contraseña de ambos usuarios: Tienda#Ur8x (cumple la política de contraseñas)
INSERT INTO clientes (nombre, apellido, email, password_hash, rol, estado) VALUES
('Admin', 'Demo', 'admin@onach.test', '$2b$12$V/rb4vHYMADBZx8uijoNA.g0YKM5zwjpzAu6Pqwf5jye5DYZ44.P2', 'admin', 'activo'),
('Ana', 'Cliente', 'cliente@onach.test', '$2b$12$V/rb4vHYMADBZx8uijoNA.g0YKM5zwjpzAu6Pqwf5jye5DYZ44.P2', 'cliente', 'activo')
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), rol = VALUES(rol), estado = 'activo', intentos_fallidos = 0, bloqueo_hasta = NULL;

-- =====================================================================
-- Onach Urban Store - Esquema completo de la base de datos (MySQL 8)
-- Reconstruido a partir de todas las consultas de controllers/ y
-- middlewares/ e integrando roles_migration.sql y security_v1_migration.sql.
-- Se usa para generar los entornos de pruebas, preproducción y producción.
-- Idempotente: puede ejecutarse sobre una base vacía o existente.
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS roles (
    id_rol         INT AUTO_INCREMENT PRIMARY KEY,
    nombre         VARCHAR(50)  NOT NULL UNIQUE,
    descripcion    VARCHAR(255) NULL,
    estado         ENUM('activo','inactivo') NOT NULL DEFAULT 'activo',
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS clientes (
    id_cliente        INT AUTO_INCREMENT PRIMARY KEY,
    nombre            VARCHAR(80)  NOT NULL,
    apellido          VARCHAR(80)  NOT NULL DEFAULT '',
    email             VARCHAR(150) NOT NULL UNIQUE,
    password_hash     VARCHAR(255) NOT NULL,
    rol               VARCHAR(50)  NOT NULL DEFAULT 'cliente',
    estado            ENUM('activo','inactivo') NOT NULL DEFAULT 'inactivo',
    token_activacion  VARCHAR(128) NULL,
    intentos_fallidos INT NOT NULL DEFAULT 0,
    bloqueo_hasta     DATETIME NULL,
    fecha_registro    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_clientes_token_activacion (token_activacion),
    INDEX idx_clientes_rol (rol)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS productos (
    id_producto INT AUTO_INCREMENT PRIMARY KEY,
    nombre      VARCHAR(150)  NOT NULL,
    precio      DECIMAL(10,2) NOT NULL CHECK (precio >= 0),
    categoria   VARCHAR(60)   NOT NULL,
    imagen_url  VARCHAR(255)  NULL,
    descripcion TEXT NULL,
    INDEX idx_productos_categoria (categoria),
    INDEX idx_productos_precio (precio),
    INDEX idx_productos_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS variantes_producto (
    id_variante INT AUTO_INCREMENT PRIMARY KEY,
    id_producto INT NOT NULL,
    talla       VARCHAR(10) NOT NULL,
    stock       INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
    UNIQUE KEY uq_variante_producto_talla (id_producto, talla),
    INDEX idx_variantes_talla_stock (talla, stock),
    CONSTRAINT fk_variantes_producto FOREIGN KEY (id_producto) REFERENCES productos(id_producto) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS carrito (
    id_cliente  INT NOT NULL,
    id_variante INT NOT NULL,
    cantidad    INT NOT NULL DEFAULT 1 CHECK (cantidad > 0),
    fecha_agregado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_cliente, id_variante),
    CONSTRAINT fk_carrito_cliente  FOREIGN KEY (id_cliente)  REFERENCES clientes(id_cliente) ON DELETE CASCADE,
    CONSTRAINT fk_carrito_variante FOREIGN KEY (id_variante) REFERENCES variantes_producto(id_variante) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pedidos (
    id_pedido    INT AUTO_INCREMENT PRIMARY KEY,
    id_cliente   INT NOT NULL,
    total        DECIMAL(10,2) NOT NULL,
    estado       ENUM('pendiente','pagado','enviado','entregado','cancelado') NOT NULL DEFAULT 'pagado',
    fecha_pedido TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_pedidos_cliente_fecha (id_cliente, fecha_pedido),
    CONSTRAINT fk_pedidos_cliente FOREIGN KEY (id_cliente) REFERENCES clientes(id_cliente)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS detalle_pedido (
    id_detalle      INT AUTO_INCREMENT PRIMARY KEY,
    id_pedido       INT NOT NULL,
    id_variante     INT NOT NULL,
    cantidad        INT NOT NULL CHECK (cantidad > 0),
    precio_unitario DECIMAL(10,2) NOT NULL,
    CONSTRAINT fk_detalle_pedido   FOREIGN KEY (id_pedido)   REFERENCES pedidos(id_pedido) ON DELETE CASCADE,
    CONSTRAINT fk_detalle_variante FOREIGN KEY (id_variante) REFERENCES variantes_producto(id_variante)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sessions (
    id_sesion      INT AUTO_INCREMENT PRIMARY KEY,
    id_cliente     INT NOT NULL,
    dispositivo    VARCHAR(255) NOT NULL,
    direccion_ip   VARCHAR(64)  NOT NULL,
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    activa         BOOLEAN NOT NULL DEFAULT TRUE,
    INDEX idx_sessions_cliente_activa (id_cliente, activa)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id_refresh       INT AUTO_INCREMENT PRIMARY KEY,
    id_cliente       INT NOT NULL,
    id_sesion        INT NULL,
    token            VARCHAR(255) NOT NULL UNIQUE,
    fecha_creacion   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_expiracion DATETIME NOT NULL,
    revocado         BOOLEAN NOT NULL DEFAULT FALSE,
    INDEX idx_refresh_cliente (id_cliente),
    INDEX idx_refresh_sesion (id_sesion),
    INDEX idx_refresh_vigencia (revocado, fecha_expiracion)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mfa_codes (
    id_mfa           INT AUTO_INCREMENT PRIMARY KEY,
    id_cliente       INT NOT NULL,
    codigo_secreto   VARCHAR(10) NOT NULL,
    fecha_expiracion DATETIME NOT NULL,
    usado            BOOLEAN NOT NULL DEFAULT FALSE,
    INDEX idx_mfa_cliente_expiracion (id_cliente, fecha_expiracion, usado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS password_resets (
    id_reset           INT AUTO_INCREMENT PRIMARY KEY,
    id_cliente         INT NOT NULL,
    token_recuperacion VARCHAR(128) NOT NULL,
    metodo             VARCHAR(20)  NOT NULL DEFAULT 'email',
    fecha_expiracion   DATETIME NOT NULL,
    usado              BOOLEAN NOT NULL DEFAULT FALSE,
    INDEX idx_password_resets_cliente (id_cliente, usado, fecha_expiracion)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS consentimientos (
    id_consentimiento INT AUTO_INCREMENT PRIMARY KEY,
    id_cliente        INT NOT NULL,
    tipo              VARCHAR(80) NOT NULL,
    aceptado          BOOLEAN NOT NULL DEFAULT FALSE,
    version           VARCHAR(30) NOT NULL DEFAULT 'v1.0',
    fecha_aceptacion  DATETIME NULL,
    origen            VARCHAR(80) NULL,
    INDEX idx_consentimientos_cliente (id_cliente, tipo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_logs (
    id_log    INT AUTO_INCREMENT PRIMARY KEY,
    usuario   VARCHAR(150) NULL,
    ip        VARCHAR(64)  NULL,
    ruta      VARCHAR(255) NULL,
    resultado VARCHAR(50)  NULL,
    fecha     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_fecha (fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO roles (nombre, descripcion, estado) VALUES
('cliente', 'Usuario final de la tienda', 'activo'),
('admin', 'Administrador de la aplicación', 'activo'),
('superadmin', 'Administrador con privilegios elevados', 'activo')
ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion);

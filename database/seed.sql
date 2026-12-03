-- Onach Urban Store - Catálogo inicial (todos los entornos)
-- Idempotente: solo inserta si el catálogo está vacío.
SET NAMES utf8mb4;

INSERT INTO productos (nombre, precio, categoria, imagen_url, descripcion)
SELECT * FROM (
    SELECT 'Sudadera BoneFish Black' AS nombre, 899.00 AS precio, 'sudaderas' AS categoria, 'imagenes/BoneFishBlack.jpg' AS imagen_url, 'Sudadera oversize de algodón con estampado BoneFish.' AS descripcion UNION ALL
    SELECT 'Sudadera BoneFish Blue', 899.00, 'sudaderas', 'imagenes/BoneFishBlue.jpg', 'Sudadera azul con capucha y estampado frontal.' UNION ALL
    SELECT 'Playera BoneFish Creed', 449.00, 'playeras', 'imagenes/BonefishCreed.jpg', 'Playera de algodón peinado, corte regular.' UNION ALL
    SELECT 'Playera BoneFish Sky', 449.00, 'playeras', 'imagenes/BoneFishSky.jpg', 'Playera con gráfico en espalda.' UNION ALL
    SELECT 'Playera Sullen Skull', 499.00, 'playeras', 'imagenes/SullenSkull.jpg', 'Playera Sullen con arte de calavera.' UNION ALL
    SELECT 'Playera Sullen Rose', 499.00, 'playeras', 'imagenes/SullenRose.jpg', 'Playera Sullen con estampado de rosas.' UNION ALL
    SELECT 'Playera Sullen Art Skull', 519.00, 'playeras', 'imagenes/SullenArtSkull.jpg', 'Edición de arte, tinta de alta duración.' UNION ALL
    SELECT 'Gorra Sullen Yellow', 399.00, 'gorras', 'imagenes/SullenHatYellow.jpg', 'Gorra snapback bordada.' UNION ALL
    SELECT 'Gorra Sullen Black', 399.00, 'gorras', 'imagenes/SullenHat.jpg', 'Gorra snapback negra.' UNION ALL
    SELECT 'Short BoneFish Grey', 549.00, 'shorts', 'imagenes/BoneFishShortGrey.jpg', 'Short deportivo de felpa.' UNION ALL
    SELECT 'Short Sullen Jeans', 649.00, 'shorts', 'imagenes/SullenShortJeans.jpg', 'Short de mezclilla con deslavado.' UNION ALL
    SELECT 'Máscara BoneFish', 249.00, 'accesorios', 'imagenes/BoneFishMask.jpg', 'Cubrebocas de tela con diseño BoneFish.'
) AS semilla
WHERE NOT EXISTS (SELECT 1 FROM productos);

-- Cuatro tallas por producto con existencias iniciales
INSERT IGNORE INTO variantes_producto (id_producto, talla, stock)
SELECT p.id_producto, t.talla, t.stock
FROM productos p
CROSS JOIN (SELECT 'CH' AS talla, 10 AS stock UNION ALL SELECT 'M', 15 UNION ALL SELECT 'G', 12 UNION ALL SELECT 'XG', 3) t;

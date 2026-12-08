-- Vista del inventario con categoría y alerta de stock
CREATE OR REPLACE VIEW vista_inventario_stock AS
SELECT
    i.codigo,
    i.nombre,
    c.nombre AS categoria,
    i.cantidad,
    i.stock_minimo,
    i.unidad_medida,
    (i.cantidad <= i.stock_minimo) AS alerta_stock
FROM insumos AS i
INNER JOIN categorias AS c
    ON c.id_categoria = i.id_categoria;

-- Uso de la vista
SELECT * FROM vista_inventario_stock;

-- Funciones de agregación: COUNT, SUM y AVG
SELECT
    COUNT(*) AS total_insumos,
    SUM(cantidad) AS total_existencias,
    AVG(cantidad) AS promedio_existencias
FROM insumos;

-- Subconsulta: insumo con mayor existencia
SELECT codigo, nombre, cantidad
FROM insumos
WHERE cantidad = (
    SELECT MAX(cantidad)
    FROM insumos
);
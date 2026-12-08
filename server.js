
require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs/promises');
const multer = require('multer');
const app = express();
const PORT = process.env.PORT || 3000;
const subirArchivo = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, callback) => {
        const tiposPermitidos = [
            'application/pdf',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        ];

        if (tiposPermitidos.includes(file.mimetype)) {
            return callback(null, true);
        }

        callback(new Error('Solo se permiten archivos PDF o Excel'));
    }
});

// Configuración de Express
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: false,
        maxAge: 1000 * 60 * 60
    }
}));
app.use(express.static(path.join(__dirname, 'public')));

// Conexión con MySQL
const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    allowPublicKeyRetrieval: true
});

// Página principal
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.post('/api/login', async (req, res) => {
    const { correo, password } = req.body;

    if (typeof correo !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ error: 'Correo y contraseña son obligatorios' });
    }

    try {
        const [usuarios] = await db.query(
            'SELECT id_usuario, nombre, correo, password, rol FROM usuarios WHERE correo = ?',
            [correo]
        );

        const usuario = usuarios[0];

        if (!usuario) {
            return res.status(401).json({ error: 'Credenciales incorrectas' });
        }

        let passwordValida = false;

        if (usuario.password.startsWith('$2')) {
            passwordValida = await bcrypt.compare(password, usuario.password);
        } else {
            passwordValida = password === usuario.password;

            if (passwordValida) {
                const hash = await bcrypt.hash(password, 10);
                await db.query(
                    'UPDATE usuarios SET password = ? WHERE id_usuario = ?',
                    [hash, usuario.id_usuario]
                );
            }
        }

        if (!passwordValida) {
            return res.status(401).json({ error: 'Credenciales incorrectas' });
        }

        await new Promise((resolve, reject) => {
            req.session.regenerate(error => error ? reject(error) : resolve());
        });

        req.session.usuario = {
            id_usuario: usuario.id_usuario,
            nombre: usuario.nombre,
            correo: usuario.correo,
            rol: usuario.rol
        };

        return res.json({
            mensaje: 'Inicio de sesión correcto',
            usuario: req.session.usuario
        });
    } catch (error) {
        console.error('Error al iniciar sesión:', error);
        return res.status(500).json({ error: 'Error interno del servidor' });
    }
});
// Comprobar conexión
app.get('/api/sesion', (req, res) => {
    if (!req.session.usuario) {
        return res.json({ autenticado: false });
    }

    return res.json({
        autenticado: true,
        usuario: req.session.usuario
    });
});
app.post('/api/logout', (req, res) => {
    req.session.destroy(error => {
        if (error) {
            return res.status(500).json({ error: 'No se pudo cerrar la sesión' });
        }

        res.clearCookie('connect.sid');
        return res.json({ mensaje: 'Sesión cerrada correctamente' });
    });
});
app.use('/api', (req, res, next) => {
    if (!req.session.usuario) {
        return res.status(401).json({
            error: 'Inicia sesión para continuar'
        });
    }

    if (req.method === 'DELETE' && req.session.usuario.rol !== 'admin') {
        return res.status(403).json({
            error: 'Solo un administrador puede eliminar registros'
        });
    }

    next();
});
app.get('/api/estado-db', async (req, res) => { 
    try {
        const [resultado] = await db.query('SELECT 1 AS conexion');

        res.json({
            estado: 'Conectado',
            mensaje: 'Base de datos funcionando correctamente',
            resultado
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}); 
app.post('/api/archivos', subirArchivo.single('archivo'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Selecciona un archivo PDF o Excel' });
    }

    const nombreGuardado = `${Date.now()}-${path.basename(req.file.originalname)}`;
    const rutaCompleta = path.join(__dirname, 'uploads', nombreGuardado);
    const rutaRelativa = `uploads/${nombreGuardado}`;

    try {
        await fs.writeFile(rutaCompleta, req.file.buffer);

        const [resultado] = await db.query(
            `INSERT INTO archivos
                (nombre_archivo, ruta_archivo, tipo_archivo, id_usuario, contenido)
             VALUES (?, ?, ?, ?, ?)`,
            [
                req.file.originalname,
                rutaRelativa,
                req.file.mimetype,
                req.session.usuario.id_usuario,
                req.file.buffer
            ]
        );

        return res.status(201).json({
            mensaje: 'Archivo guardado en el servidor y en la base de datos',
            id_archivo: resultado.insertId,
            nombre_archivo: req.file.originalname
        });
    } catch (error) {
        try {
            await fs.unlink(rutaCompleta);
        } catch {}

       console.error('Error al guardar archivo:', error.message);
        return res.status(500).json({ error: 'No se pudo guardar el archivo' });
    }
});  
app.get('/api/archivos/:id/descargar', async (req, res) => {
    try {
        const [archivos] = await db.query(
            `SELECT nombre_archivo, tipo_archivo, contenido
             FROM archivos
             WHERE id_archivo = ?`,
            [Number(req.params.id)]
        );

        if (archivos.length === 0 || !archivos[0].contenido) {
            return res.status(404).json({ error: 'Archivo no encontrado' });
        }

        const archivo = archivos[0];

        res.setHeader(
            'Content-Type',
            archivo.tipo_archivo || 'application/octet-stream'
        );
        res.setHeader(
            'Content-Disposition',
            `attachment; filename*=UTF-8''${encodeURIComponent(archivo.nombre_archivo)}`
        );

        return res.send(archivo.contenido);
    } catch (error) {
        console.error('Error al descargar archivo:', error);
        return res.status(500).json({ error: 'No se pudo descargar el archivo' });
    }
});  
app.get('/api/archivos', async (req, res) => {
    try {
        const [archivos] = await db.query(
            `SELECT id_archivo, nombre_archivo, tipo_archivo, fecha_subida
             FROM archivos
             ORDER BY fecha_subida DESC`
        );

        return res.json(archivos);
    } catch (error) {
        console.error('Error al consultar archivos:', error);
        return res.status(500).json({ error: 'No se pudieron consultar los archivos' });
    }
});
app.get('/api/reportes/inventario', async (req, res) => {
    try {
        const [filasResumen] = await db.query(`
            SELECT
                COUNT(*) AS total_insumos,
                COALESCE(SUM(cantidad), 0) AS total_existencias,
                COALESCE(SUM(cantidad <= stock_minimo), 0) AS stock_bajo
            FROM insumos
        `);

        const [insumos] = await db.query(`
            SELECT
                codigo,
                nombre,
                categoria,
                cantidad,
                stock_minimo,
                unidad_medida,
                alerta_stock
            FROM vista_inventario_stock
            ORDER BY nombre
        `);

        return res.json({
            resumen: filasResumen[0],
            insumos
        });
    } catch (error) {
        console.error('Error al generar reporte:', error.message);
        return res.status(500).json({ error: 'No se pudo generar el reporte' });
    }
});
// =====================================
// CONSULTAR CATEGORIAS
// =====================================

app.get('/api/categorias', async (req, res) => {
    try {
        const [categorias] = await db.query(
            'SELECT * FROM categorias ORDER BY nombre'
        );

        res.json(categorias);

    } catch (error) {
        res.status(500).json({ mensaje: error.message });
    }
});

// =====================================
// CONSULTAR PROVEEDORES
// =====================================

app.get('/api/proveedores', async (req, res) => {
    try {
        const [proveedores] = await db.query(
            'SELECT * FROM proveedores ORDER BY nombre'
        );

        res.json(proveedores);

    } catch (error) {
        res.status(500).json({ mensaje: error.message });
    }
});

// =====================================
// CRUD DE INSUMOS
// =====================================

// CONSULTAR TODOS LOS INSUMOS
app.get('/api/insumos', async (req, res) => {
    try {
        const [insumos] = await db.query(`
            SELECT
                i.id_insumo,
                i.codigo,
                i.nombre,
                i.descripcion,
                i.id_categoria,
                i.id_proveedor,
                i.cantidad,
                i.stock_minimo,
                i.unidad_medida,
                i.fecha_caducidad,
                c.nombre AS categoria,
                p.nombre AS proveedor
            FROM insumos i
            INNER JOIN categorias c
                ON i.id_categoria = c.id_categoria
            LEFT JOIN proveedores p
                ON i.id_proveedor = p.id_proveedor
            ORDER BY i.id_insumo DESC
        `);

        res.json(insumos);
    } catch (error) {
        res.status(500).json({ mensaje: error.message });
    }
});

// REGISTRAR UN INSUMO
app.post('/api/insumos', async (req, res) => {
    try {
        const {
            codigo,
            nombre,
            descripcion,
            id_categoria,
            id_proveedor,
            cantidad,
            stock_minimo,
            unidad_medida,
            fecha_caducidad
        } = req.body;

        if (!codigo || !nombre || !id_categoria || !unidad_medida) {
            return res.status(400).json({
                mensaje: 'Completa los campos obligatorios.'
            });
        }

        const cantidadNum = Number(cantidad);
        const stockNum = Number(stock_minimo);

        if (!Number.isInteger(cantidadNum) || cantidadNum < 0 ||
            !Number.isInteger(stockNum) || stockNum < 0) {
            return res.status(400).json({
                mensaje: 'Las cantidades deben ser números enteros no negativos.'
            });
        }

        const [resultado] = await db.query(`
            INSERT INTO insumos
            (codigo, nombre, descripcion, id_categoria,
             id_proveedor, cantidad, stock_minimo,
             unidad_medida, fecha_caducidad)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            codigo,
            nombre,
            descripcion || null,
            Number(id_categoria),
            id_proveedor ? Number(id_proveedor) : null,
            cantidadNum,
            stockNum,
            unidad_medida,
            fecha_caducidad || null
        ]);

        res.status(201).json({
            mensaje: 'Insumo registrado correctamente.',
            id_insumo: resultado.insertId
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'Ya existe un insumo con ese código.'
            });
        }

        res.status(500).json({ mensaje: error.message });
    }
});

// EDITAR UN INSUMO
app.put('/api/insumos/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const {
            codigo,
            nombre,
            descripcion,
            id_categoria,
            id_proveedor,
            cantidad,
            stock_minimo,
            unidad_medida,
            fecha_caducidad
        } = req.body;

        if (!codigo || !nombre || !id_categoria || !unidad_medida) {
            return res.status(400).json({
                mensaje: 'Completa los campos obligatorios.'
            });
        }

        const cantidadNum = Number(cantidad);
        const stockNum = Number(stock_minimo);

        if (!Number.isInteger(cantidadNum) || cantidadNum < 0 ||
            !Number.isInteger(stockNum) || stockNum < 0) {
            return res.status(400).json({
                mensaje: 'Las cantidades deben ser números enteros no negativos.'
            });
        }

        const [resultado] = await db.query(`
            UPDATE insumos SET
                codigo = ?,
                nombre = ?,
                descripcion = ?,
                id_categoria = ?,
                id_proveedor = ?,
                cantidad = ?,
                stock_minimo = ?,
                unidad_medida = ?,
                fecha_caducidad = ?
            WHERE id_insumo = ?
        `, [
            codigo,
            nombre,
            descripcion || null,
            Number(id_categoria),
            id_proveedor ? Number(id_proveedor) : null,
            cantidadNum,
            stockNum,
            unidad_medida,
            fecha_caducidad || null,
            Number(id)
        ]);

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensaje: 'No se encontró el insumo.'
            });
        }

        res.json({ mensaje: 'Insumo actualizado correctamente.' });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'Ese código ya pertenece a otro insumo.'
            });
        }

        res.status(500).json({ mensaje: error.message });
    }
});

// ELIMINAR UN INSUMO
app.delete('/api/insumos/:id', async (req, res) => {
    try {
        const [resultado] = await db.query(
            'DELETE FROM insumos WHERE id_insumo = ?',
            [Number(req.params.id)]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensaje: 'No se encontró el insumo.'
            });
        }

        res.json({ mensaje: 'Insumo eliminado correctamente.' });

    } catch (error) {
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                mensaje: 'No se puede eliminar: el insumo tiene movimientos registrados.'
            });
        }

        res.status(500).json({ mensaje: error.message });
    }
});

// =====================================
// MOVIMIENTOS DE INVENTARIO
// =====================================

// CONSULTAR MOVIMIENTOS
app.get('/api/movimientos', async (req, res) => {
    try {
        const [movimientos] = await db.query(`
            SELECT
                m.id_movimiento,
                m.id_insumo,
                i.codigo,
                i.nombre AS insumo,
                m.tipo,
                m.cantidad,
                m.observaciones,
                m.fecha_movimiento
            FROM movimientos m
            INNER JOIN insumos i
                ON m.id_insumo = i.id_insumo
            ORDER BY m.fecha_movimiento DESC
        `);

        res.json(movimientos);

    } catch (error) {
        res.status(500).json({ mensaje: error.message });
    }
});

// REGISTRAR ENTRADA O SALIDA
app.post('/api/movimientos', async (req, res) => {
    const { id_insumo, tipo, cantidad, observaciones } = req.body;

    if (!id_insumo || !['entrada', 'salida'].includes(tipo) ||
        !Number.isInteger(Number(cantidad)) || Number(cantidad) <= 0) {
        return res.status(400).json({
            mensaje: 'Verifica el insumo, tipo y cantidad del movimiento.'
        });
    }

    let conexion;

    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();

        const [insumos] = await conexion.query(
            'SELECT cantidad FROM insumos WHERE id_insumo = ? FOR UPDATE',
            [id_insumo]
        );

        if (insumos.length === 0) {
            throw new Error('El insumo no existe.');
        }

        const existenciaActual = Number(insumos[0].cantidad);
        const cantidadMovimiento = Number(cantidad);

        let nuevaExistencia;

        if (tipo === 'entrada') {
            nuevaExistencia = existenciaActual + cantidadMovimiento;
        } else {
            if (existenciaActual < cantidadMovimiento) {
                throw new Error('No hay existencias suficientes para esta salida.');
            }

            nuevaExistencia = existenciaActual - cantidadMovimiento;
        }

        await conexion.query(
            'UPDATE insumos SET cantidad = ? WHERE id_insumo = ?',
            [nuevaExistencia, id_insumo]
        );

        await conexion.query(`
            INSERT INTO movimientos
            (id_insumo, id_usuario, tipo, cantidad, observaciones)
            VALUES (?, 1, ?, ?, ?)
        `, [
            id_insumo,
            tipo,
            cantidadMovimiento,
            observaciones || null
        ]);

        await conexion.commit();

        res.status(201).json({
            mensaje: 'Movimiento registrado correctamente.',
            existencia_anterior: existenciaActual,
            existencia_actual: nuevaExistencia
        });

    } catch (error) {
        if (conexion) {
            await conexion.rollback();
        }

        res.status(400).json({ mensaje: error.message });

    } finally {
        if (conexion) conexion.release();
    }
});

// INICIAR SERVIDOR
async function iniciarServidor() {
    try {
        const conexion = await db.getConnection();

        console.log('MySQL conectado correctamente');

        conexion.release();

        app.listen(PORT, () => {
            console.log(`Servidor funcionando en http://localhost:${PORT}`);
        });

    } catch (error) {
        console.error('Error al conectar con MySQL:', error.message);
        process.exit(1);
    }
}

iniciarServidor();

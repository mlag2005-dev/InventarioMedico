
const form = document.getElementById('formInsumo');
const tabla = document.getElementById('tablaInsumos');
const mensaje = document.getElementById('mensajeFormulario');

let insumosActuales = [];

// Evitar insertar texto HTML recibido desde la base de datos
function escapar(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, caracter => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[caracter]);
}

// Consultar categorías
async function cargarCategorias() {
    const respuesta = await fetch('/api/categorias');
    if (!respuesta.ok) throw new Error('No se pudieron cargar las categorías');

    const categorias = await respuesta.json();
    const selector = document.getElementById('id_categoria');

    selector.innerHTML = '<option value="">Seleccionar categoría</option>';

    categorias.forEach(categoria => {
        selector.innerHTML += `
            <option value="${categoria.id_categoria}">
                ${escapar(categoria.nombre)}
            </option>
        `;
    });
}

// Consultar proveedores
// Consultar proveedores
async function cargarProveedores() {
    const respuesta = await fetch('/api/proveedores');

    if (!respuesta.ok) {
        throw new Error('No se pudieron cargar los proveedores');
    }

    const proveedores = await respuesta.json();
    document.getElementById('totalProveedores').textContent = proveedores.length;

    const selector = document.getElementById('id_proveedor');
    const lista = document.getElementById('listaProveedores');
 const contador = document.querySelector('#proveedores h2 span');

    selector.innerHTML = '<option value="">Sin proveedor</option>';

    selector.innerHTML += proveedores.map(proveedor => `
        <option value="${proveedor.id_proveedor}">
            ${escapar(proveedor.nombre)}
        </option>
    `).join('');

    contador.textContent = proveedores.length;

    lista.innerHTML = proveedores.map(proveedor => `
        <p>
            <strong>${escapar(proveedor.nombre)}</strong>
            — ${escapar(proveedor.telefono)}
        </p>
    `).join('');
}


// Consultar inventario
async function cargarInsumos() {
    try {
        const respuesta = await fetch('/api/insumos');
        if (!respuesta.ok) throw new Error('Error al consultar inventario');

        insumosActuales = await respuesta.json();

        mostrarInsumos(insumosActuales);

        document.getElementById('totalInsumos').textContent =
            insumosActuales.length;

        document.getElementById('stockBajo').textContent =
            insumosActuales.filter(
                i => Number(i.cantidad) <= Number(i.stock_minimo)
            ).length;

    } catch (error) {
        tabla.innerHTML = `
            <tr><td colspan="8">${escapar(error.message)}</td></tr>
        `;
    }
}

// Mostrar tabla
function mostrarInsumos(insumos) {
    if (insumos.length === 0) {
        tabla.innerHTML = `
            <tr>
                <td colspan="8">No hay insumos registrados.</td>
            </tr>
        `;
        return;
    }

    tabla.innerHTML = insumos.map(insumo => {
        const bajo = Number(insumo.cantidad) <= Number(insumo.stock_minimo);

        return `
            <tr>
                <td>${escapar(insumo.codigo)}</td>
                <td>${escapar(insumo.nombre)}</td>
                <td>${escapar(insumo.categoria)}</td>
                <td>${escapar(insumo.proveedor || 'Sin proveedor')}</td>
                <td>${escapar(insumo.cantidad)}</td>
                <td>${escapar(insumo.unidad_medida)}</td>
                <td>
                    <span class="${bajo ? 'estado-bajo' : 'estado-normal'}">
                        ${bajo ? 'Stock bajo' : 'Disponible'}
                    </span>
                </td>
                <td>
                    <button type="button"
                        class="btn-editar"
                        data-accion="editar"
                        data-id="${insumo.id_insumo}">
                        Editar
                    </button>

                    <button type="button"
                        class="btn-eliminar"
                        data-accion="eliminar"
                        data-id="${insumo.id_insumo}">
                        Eliminar
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// Registrar o actualizar insumo
form.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const id = document.getElementById('idInsumo').value;

    const datos = {
        codigo: document.getElementById('codigo').value.trim(),
        nombre: document.getElementById('nombre').value.trim(),
        descripcion: document.getElementById('descripcion').value.trim(),
        id_categoria: document.getElementById('id_categoria').value,
        id_proveedor: document.getElementById('id_proveedor').value,
        cantidad: document.getElementById('cantidad').value,
        stock_minimo: document.getElementById('stock_minimo').value,
        unidad_medida: document.getElementById('unidad_medida').value,
        fecha_caducidad: document.getElementById('fecha_caducidad').value
    };

    try {
        const respuesta = await fetch(
            id ? `/api/insumos/${id}` : '/api/insumos',
            {
                method: id ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(datos)
            }
        );

        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.mensaje || 'No se pudo guardar');
        }

        mensaje.textContent = resultado.mensaje;
        mensaje.className = 'mensaje-exito';

        limpiarFormulario();
        await cargarInsumos();

    } catch (error) {
        mensaje.textContent = error.message;
        mensaje.className = 'mensaje-error';
    }
});

// Editar o eliminar mediante los botones de la tabla
tabla.addEventListener('click', async (evento) => {
    const boton = evento.target.closest('button[data-accion]');
    if (!boton) return;

    const id = Number(boton.dataset.id);
    const accion = boton.dataset.accion;

    if (accion === 'editar') {
        const insumo = insumosActuales.find(
            item => Number(item.id_insumo) === id
        );

        if (!insumo) return;

        document.getElementById('idInsumo').value = insumo.id_insumo;
        document.getElementById('codigo').value = insumo.codigo;
        document.getElementById('nombre').value = insumo.nombre;
        document.getElementById('descripcion').value = insumo.descripcion || '';
        document.getElementById('id_categoria').value = insumo.id_categoria;
        document.getElementById('id_proveedor').value = insumo.id_proveedor || '';
        document.getElementById('cantidad').value = insumo.cantidad;
        document.getElementById('stock_minimo').value = insumo.stock_minimo;
        document.getElementById('unidad_medida').value = insumo.unidad_medida;
        document.getElementById('fecha_caducidad').value =
            insumo.fecha_caducidad
                ? String(insumo.fecha_caducidad).slice(0, 10)
                : '';

        document.getElementById('tituloFormulario').textContent = 'Editar insumo';
        document.getElementById('btnGuardar').textContent = 'Actualizar insumo';

        document.getElementById('registro').scrollIntoView({
            behavior: 'smooth'
        });
    }

    if (accion === 'eliminar') {
        if (!confirm('¿Seguro que deseas eliminar este insumo?')) return;

        try {
            const respuesta = await fetch(`/api/insumos/${id}`, {
                method: 'DELETE'
            });

            const resultado = await respuesta.json();

            if (!respuesta.ok) {
                throw new Error(resultado.mensaje);
            }

            alert(resultado.mensaje);
            await cargarInsumos();

        } catch (error) {
            alert(error.message);
        }
    }
});

// Buscar insumos
document.getElementById('buscarInsumo').addEventListener('input', (evento) => {
    const busqueda = evento.target.value.toLowerCase();

    const filtrados = insumosActuales.filter(insumo =>
        insumo.nombre.toLowerCase().includes(busqueda) ||
        insumo.codigo.toLowerCase().includes(busqueda)
    );

    mostrarInsumos(filtrados);
});

// Limpiar formulario
function limpiarFormulario() {
    form.reset();
    document.getElementById('idInsumo').value = '';
    document.getElementById('tituloFormulario').textContent =
        'Registrar nuevo insumo';
    document.getElementById('btnGuardar').textContent = 'Guardar insumo';
}

// Cancelar edición
document.getElementById('btnCancelar').addEventListener('click', () => {
    limpiarFormulario();
    mensaje.textContent = '';
});


async function cargarMovimientos() {
    const respuesta = await fetch('/api/movimientos');

    if (!respuesta.ok) {
        throw new Error('No se pudieron cargar los movimientos');
    }

    const movimientos = await respuesta.json();

    const tablaMovimientos = document.getElementById('tablaMovimientos');

    if (movimientos.length === 0) {
        tablaMovimientos.innerHTML =
            '<tr><td colspan="6">No hay movimientos registrados.</td></tr>';
    } else {
        tablaMovimientos.innerHTML = movimientos.map(m => `
            <tr>
                <td>${escapar(m.fecha_movimiento)}</td>
                <td>${escapar(m.codigo)}</td>
                <td>${escapar(m.insumo)}</td>
                <td>${escapar(m.tipo)}</td>
                <td>${escapar(m.cantidad)}</td>
                <td>${escapar(m.observaciones || '-')}</td>
            </tr>
        `).join('');
    }
}

async function cargarInsumosMovimiento() {
    console.log('ENTRÓ A CARGAR INSUMOS DE MOVIMIENTO');
    const respuesta = await fetch('/api/insumos');

    if (!respuesta.ok) throw new Error('Error al cargar insumos');

    const insumos = await respuesta.json();

    const selector = document.getElementById('movimientoInsumo');

    selector.innerHTML = '<option value="">Seleccionar insumo</option>';

    insumos.forEach(i => {
        selector.innerHTML += `
            <option value="${i.id_insumo}">
                ${escapar(i.codigo)} - ${escapar(i.nombre)}
                (Existencias: ${escapar(i.cantidad)})
            </option>
        `;
    });
}

document.getElementById('formMovimiento').addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const mensaje = document.getElementById('mensajeMovimiento');

    const datos = {
        id_insumo: document.getElementById('movimientoInsumo').value,
        tipo: document.getElementById('tipoMovimiento').value,
        cantidad: Number(document.getElementById('cantidadMovimiento').value),
        observaciones: document.getElementById('observacionesMovimiento').value.trim()
    };

    try {
        const respuesta = await fetch('/api/movimientos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos)
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) throw new Error(resultado.mensaje);

        mensaje.textContent =
            `${resultado.mensaje} Existencias actuales: ${resultado.existencia_actual}`;

        mensaje.className = 'mensaje-exito';

        evento.target.reset();

        await cargarInsumos();
        await cargarInsumosMovimiento();
        await cargarMovimientos();
        await cargarArchivos();

    } catch (error) {
        mensaje.textContent = error.message;
        mensaje.className = 'mensaje-error';
    }
});


async function iniciarSistema() {
    console.log('APP.JS SE ESTÁ EJECUTANDO');
    try {
        await cargarCategorias();
        await cargarProveedores();
        await cargarInsumos();
        await cargarInsumosMovimiento();
        await cargarMovimientos();
        await cargarArchivos();
    } catch (error) {
        mensaje.textContent = error.message;
        mensaje.className = 'mensaje-error';
    }

}
const formLogin = document.getElementById('formLogin');
const seccionLogin = document.getElementById('login');
const aplicacion = document.getElementById('aplicacion');
const mensajeLogin = document.getElementById('mensajeLogin');
const btnCerrarSesion = document.getElementById('btnCerrarSesion');

formLogin.addEventListener('submit', async evento => {
    evento.preventDefault();

    const correo = document.getElementById('correoLogin').value;
    const password = document.getElementById('passwordLogin').value;

    try {
        const respuesta = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ correo, password })
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || 'No se pudo iniciar sesión');
        }

        mensajeLogin.textContent = '';
        formLogin.reset();
        seccionLogin.hidden = true;
        aplicacion.hidden = false;
        await iniciarSistema();
    } catch (error) {
        mensajeLogin.textContent = error.message;
        mensajeLogin.className = 'mensaje-error';
    }
});

btnCerrarSesion.addEventListener('click', async () => {
    try {
        const respuesta = await fetch('/api/logout', { method: 'POST' });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || 'No se pudo cerrar la sesión');
        }

        aplicacion.hidden = true;
        seccionLogin.hidden = false;
        formLogin.reset();
        mensajeLogin.textContent = '';
        mensajeLogin.className = '';
    } catch (error) {
        mensajeLogin.textContent = error.message;
        mensajeLogin.className = 'mensaje-error';
        seccionLogin.hidden = false;
        aplicacion.hidden = true;
    }
});
async function verificarSesion() {
    try {
        const respuesta = await fetch('/api/sesion');
        const estadoSesion = await respuesta.json();

        if (estadoSesion.autenticado) {
            seccionLogin.hidden = true;
            aplicacion.hidden = false;
            await iniciarSistema();
        } else {
            seccionLogin.hidden = false;
            aplicacion.hidden = true;
        }
    } catch (error) {
        mensajeLogin.textContent = 'No se pudo verificar la sesión';
        mensajeLogin.className = 'mensaje-error';
    }
}
const formularioArchivo = document.getElementById('formArchivo');
const entradaArchivo = document.getElementById('archivo');
const listaArchivos = document.getElementById('listaArchivos');
const mensajeArchivo = document.getElementById('mensajeArchivo');

async function cargarArchivos() {
    const respuesta = await fetch('/api/archivos');

    if (!respuesta.ok) {
        throw new Error('No se pudieron cargar los archivos');
    }

    const archivos = await respuesta.json();

    listaArchivos.innerHTML = archivos.map(archivo => `
        <li>
            ${escapar(archivo.nombre_archivo)}
            <a href="/api/archivos/${Number(archivo.id_archivo)}/descargar">Descargar</a>
        </li>
    `).join('') || '<li>Sin archivos guardados</li>';
}

formularioArchivo.addEventListener('submit', async evento => {
    evento.preventDefault();

    const archivo = entradaArchivo.files[0];

    if (!archivo) {
        mensajeArchivo.textContent = 'Selecciona un archivo';
        return;
    }

    const datos = new FormData();
    datos.append('archivo', archivo);

    try {
        const respuesta = await fetch('/api/archivos', {
            method: 'POST',
            body: datos
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || 'No se pudo subir el archivo');
        }

        mensajeArchivo.textContent = resultado.mensaje;
        mensajeArchivo.className = 'mensaje-exito';
        formularioArchivo.reset();
        await cargarArchivos();
    } catch (error) {
        mensajeArchivo.textContent = error.message;
        mensajeArchivo.className = 'mensaje-error';
    }
});
const btnGenerarReporte = document.getElementById('btnGenerarReporte');
const btnImprimirReporte = document.getElementById('btnImprimirReporte');
const resumenReporte = document.getElementById('resumenReporte');
const cuerpoReporte = document.getElementById('cuerpoReporte');
const mensajeReporte = document.getElementById('mensajeReporte');

btnGenerarReporte.addEventListener('click', async () => {
    try {
        const respuesta = await fetch('/api/reportes/inventario');
        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(datos.error || 'No se pudo generar el reporte');
        }

        resumenReporte.innerHTML = `
            <p><strong>Total de insumos:</strong> ${Number(datos.resumen.total_insumos)}</p>
            <p><strong>Existencias totales:</strong> ${Number(datos.resumen.total_existencias)}</p>
            <p><strong>Insumos con stock bajo:</strong> ${Number(datos.resumen.stock_bajo)}</p>
        `;

        cuerpoReporte.innerHTML = datos.insumos.map(insumo => `
            <tr>
                <td>${escapar(insumo.codigo)}</td>
                <td>${escapar(insumo.nombre)}</td>
                <td>${escapar(insumo.categoria)}</td>
                <td>${Number(insumo.cantidad)}</td>
                <td>${Number(insumo.stock_minimo)}</td>
                <td>${escapar(insumo.unidad_medida)}</td>
                <td>${Number(insumo.alerta_stock) ? 'Stock bajo' : 'Disponible'}</td>
            </tr>
        `).join('') || '<tr><td colspan="7">No hay insumos</td></tr>';

        mensajeReporte.textContent = 'Reporte generado correctamente';
        mensajeReporte.className = 'mensaje-exito';
    } catch (error) {
        mensajeReporte.textContent = error.message;
        mensajeReporte.className = 'mensaje-error';
    }
});

btnImprimirReporte.addEventListener('click', () => {
    window.print();
});
verificarSesion();
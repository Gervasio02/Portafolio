namespace Caja.Datos;

public sealed record Migracion(int Version, string Nombre, string Sql);

/// <summary>
/// Historia del esquema. Regla: una migración publicada no se edita; los cambios van en una nueva al final.
/// </summary>
public static class Esquema
{
    /// <summary>Marca propia en la cabecera del archivo («CAJB»), para no confundir otra base con la nuestra.</summary>
    public const int IdAplicacion = 0x43414A42;

    public static int VersionActual => Migraciones[^1].Version;

    /// <summary>Tablas que son un libro: se agregan filas, no se cambian ni se borran.</summary>
    internal static readonly string[] Libros =
    [
        "ventas", "venta_lineas", "pagos", "devoluciones", "devolucion_lineas", "devolucion_pagos",
        "movimientos_caja", "movimientos_stock", "movimientos_lote", "movimientos_fiado", "compras", "compra_lineas", "acciones",
    ];

    // Va después de Libros: los campos estáticos se inician en orden y V1 lo usa.
    public static readonly IReadOnlyList<Migracion> Migraciones = [new(1, "Base inicial", V1)];

    private static string TriggersDeLibro() => string.Concat(Libros.Select(t => $"""

        CREATE TRIGGER {t}_no_cambia BEFORE UPDATE ON {t} BEGIN SELECT RAISE(ABORT, 'registro inalterable: {t}'); END;
        CREATE TRIGGER {t}_no_borra BEFORE DELETE ON {t} BEGIN SELECT RAISE(ABORT, 'registro inalterable: {t}'); END;
        """));

    private static string V1 => """
        CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL) STRICT, WITHOUT ROWID;
        CREATE TABLE correlativos (nombre TEXT PRIMARY KEY, ultimo INTEGER NOT NULL CHECK (ultimo >= 0)) STRICT, WITHOUT ROWID;
        INSERT INTO correlativos VALUES ('venta', 0), ('cotizacion', 0);

        CREATE TABLE usuarios (
            id INTEGER PRIMARY KEY,
            nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 40),
            rol TEXT NOT NULL CHECK (rol IN ('Dueno', 'Cajero')),
            pin_hash BLOB NOT NULL, pin_sal BLOB NOT NULL, pin_iteraciones INTEGER NOT NULL CHECK (pin_iteraciones > 0),
            fallidos INTEGER NOT NULL DEFAULT 0 CHECK (fallidos >= 0),
            bloqueado_hasta INTEGER NOT NULL DEFAULT 0,
            activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
            creado INTEGER NOT NULL
        ) STRICT;
        CREATE UNIQUE INDEX usuarios_nombre ON usuarios (nombre) WHERE activo = 1;

        CREATE TABLE recuperacion (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            hash BLOB NOT NULL, sal BLOB NOT NULL, iteraciones INTEGER NOT NULL,
            fallidos INTEGER NOT NULL DEFAULT 0, bloqueado_hasta INTEGER NOT NULL DEFAULT 0
        ) STRICT;

        CREATE TABLE categorias (
            id INTEGER PRIMARY KEY,
            nombre TEXT NOT NULL UNIQUE CHECK (length(nombre) BETWEEN 1 AND 40),
            color TEXT NOT NULL,
            orden INTEGER NOT NULL DEFAULT 0
        ) STRICT;

        CREATE TABLE productos (
            id INTEGER PRIMARY KEY,
            nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
            busqueda TEXT NOT NULL,
            codigo_barras TEXT CHECK (codigo_barras IS NULL OR length(codigo_barras) BETWEEN 1 AND 40),
            categoria_id INTEGER REFERENCES categorias (id) ON DELETE SET NULL,
            unidad TEXT NOT NULL CHECK (unidad IN ('Unidad', 'Kilo', 'Metro', 'Litro')),
            precio INTEGER NOT NULL CHECK (precio BETWEEN 0 AND 1000000000),
            costo INTEGER NOT NULL DEFAULT 0 CHECK (costo BETWEEN 0 AND 1000000000),
            medida TEXT,
            controla_stock INTEGER NOT NULL DEFAULT 1 CHECK (controla_stock IN (0, 1)),
            stock_mil INTEGER NOT NULL DEFAULT 0,
            minimo_mil INTEGER NOT NULL DEFAULT 0 CHECK (minimo_mil >= 0),
            favorito INTEGER NOT NULL DEFAULT 0 CHECK (favorito IN (0, 1)),
            es_combo INTEGER NOT NULL DEFAULT 0 CHECK (es_combo IN (0, 1)),
            es_ejemplo INTEGER NOT NULL DEFAULT 0 CHECK (es_ejemplo IN (0, 1)),
            activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
        ) STRICT;
        CREATE UNIQUE INDEX productos_codigo ON productos (codigo_barras) WHERE codigo_barras IS NOT NULL AND activo = 1;
        CREATE INDEX productos_busqueda ON productos (busqueda) WHERE activo = 1;
        CREATE INDEX productos_categoria ON productos (categoria_id);

        CREATE TABLE fotos (producto_id INTEGER PRIMARY KEY REFERENCES productos (id) ON DELETE CASCADE, jpeg BLOB NOT NULL) STRICT;
        CREATE TABLE agregados (
            id INTEGER PRIMARY KEY, nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 40),
            precio INTEGER NOT NULL CHECK (precio BETWEEN 0 AND 1000000000), activo INTEGER NOT NULL DEFAULT 1
        ) STRICT;
        CREATE TABLE producto_agregados (
            producto_id INTEGER NOT NULL REFERENCES productos (id) ON DELETE CASCADE,
            agregado_id INTEGER NOT NULL REFERENCES agregados (id) ON DELETE CASCADE,
            PRIMARY KEY (producto_id, agregado_id)
        ) STRICT, WITHOUT ROWID;
        CREATE TABLE combo_items (
            combo_id INTEGER NOT NULL REFERENCES productos (id) ON DELETE CASCADE,
            producto_id INTEGER NOT NULL REFERENCES productos (id),
            cantidad_mil INTEGER NOT NULL CHECK (cantidad_mil > 0),
            PRIMARY KEY (combo_id, producto_id), CHECK (combo_id <> producto_id)
        ) STRICT, WITHOUT ROWID;

        CREATE TABLE clientes (
            id INTEGER PRIMARY KEY,
            nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 60),
            busqueda TEXT NOT NULL,
            contacto TEXT,
            limite INTEGER CHECK (limite IS NULL OR limite >= 0),
            borrado INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
            creado INTEGER NOT NULL
        ) STRICT;

        CREATE TABLE cajas (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL UNIQUE, activa INTEGER NOT NULL DEFAULT 1) STRICT;
        INSERT INTO cajas (id, nombre) VALUES (1, 'Caja 1');

        CREATE TABLE turnos (
            id INTEGER PRIMARY KEY,
            caja_id INTEGER NOT NULL REFERENCES cajas (id),
            abrio_id INTEGER NOT NULL REFERENCES usuarios (id),
            abierto INTEGER NOT NULL,
            fondo INTEGER NOT NULL CHECK (fondo >= 0),
            cerro_id INTEGER REFERENCES usuarios (id),
            cerrado INTEGER,
            contado INTEGER CHECK (contado IS NULL OR contado >= 0),
            esperado INTEGER,
            nota TEXT,
            CHECK ((cerrado IS NULL) = (contado IS NULL) AND (cerrado IS NULL) = (esperado IS NULL) AND (cerrado IS NULL) = (cerro_id IS NULL))
        ) STRICT;
        CREATE UNIQUE INDEX turnos_uno_abierto ON turnos (caja_id) WHERE cerrado IS NULL;
        CREATE TRIGGER turnos_cerrado_no_cambia BEFORE UPDATE ON turnos WHEN OLD.cerrado IS NOT NULL
            BEGIN SELECT RAISE(ABORT, 'registro inalterable: turnos'); END;
        CREATE TRIGGER turnos_apertura_no_cambia BEFORE UPDATE OF caja_id, abrio_id, abierto, fondo ON turnos
            BEGIN SELECT RAISE(ABORT, 'registro inalterable: turnos'); END;
        CREATE TRIGGER turnos_no_borra BEFORE DELETE ON turnos BEGIN SELECT RAISE(ABORT, 'registro inalterable: turnos'); END;

        CREATE TABLE cotizaciones (
            id INTEGER PRIMARY KEY, numero INTEGER NOT NULL UNIQUE, fecha INTEGER NOT NULL, valida_hasta TEXT NOT NULL,
            cliente TEXT NOT NULL, carrito TEXT NOT NULL, usuario_id INTEGER NOT NULL REFERENCES usuarios (id)
        ) STRICT;

        CREATE TABLE ventas (
            id INTEGER PRIMARY KEY,
            numero INTEGER NOT NULL UNIQUE,
            clave TEXT NOT NULL UNIQUE,
            turno_id INTEGER NOT NULL REFERENCES turnos (id),
            usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
            cliente_id INTEGER REFERENCES clientes (id),
            cotizacion_id INTEGER UNIQUE REFERENCES cotizaciones (id),
            fecha INTEGER NOT NULL,
            dia TEXT NOT NULL,
            subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
            descuento INTEGER NOT NULL CHECK (descuento >= 0),
            total INTEGER NOT NULL CHECK (total >= 0),
            neto INTEGER NOT NULL,
            iva INTEGER NOT NULL,
            ajuste INTEGER NOT NULL CHECK (ajuste BETWEEN -5 AND 4),
            CHECK (total = subtotal - descuento), CHECK (total = neto + iva)
        ) STRICT;
        CREATE INDEX ventas_fecha ON ventas (fecha);
        CREATE INDEX ventas_dia ON ventas (dia);
        CREATE INDEX ventas_turno ON ventas (turno_id);
        CREATE INDEX ventas_cliente ON ventas (cliente_id) WHERE cliente_id IS NOT NULL;

        CREATE TABLE venta_lineas (
            id INTEGER PRIMARY KEY,
            venta_id INTEGER NOT NULL REFERENCES ventas (id),
            producto_id INTEGER REFERENCES productos (id),
            descripcion TEXT NOT NULL,
            unidad TEXT NOT NULL,
            cantidad_mil INTEGER NOT NULL CHECK (cantidad_mil > 0),
            precio INTEGER NOT NULL CHECK (precio >= 0),
            costo INTEGER NOT NULL CHECK (costo >= 0),
            bruto INTEGER NOT NULL CHECK (bruto >= 0),
            descuento INTEGER NOT NULL CHECK (descuento >= 0),
            total INTEGER NOT NULL CHECK (total = bruto - descuento AND total >= 0),
            agregados TEXT, nota TEXT
        ) STRICT;
        CREATE INDEX venta_lineas_venta ON venta_lineas (venta_id);
        CREATE INDEX venta_lineas_producto ON venta_lineas (producto_id);

        CREATE TABLE pagos (
            id INTEGER PRIMARY KEY,
            venta_id INTEGER NOT NULL REFERENCES ventas (id),
            medio TEXT NOT NULL CHECK (medio IN ('Efectivo', 'Tarjeta', 'Transferencia', 'Fiado')),
            monto INTEGER NOT NULL CHECK (monto >= 0),
            recibido INTEGER NOT NULL, vuelto INTEGER NOT NULL CHECK (vuelto >= 0),
            CHECK (recibido = monto + vuelto), UNIQUE (venta_id, medio)
        ) STRICT;

        CREATE TABLE devoluciones (
            id INTEGER PRIMARY KEY,
            venta_id INTEGER NOT NULL REFERENCES ventas (id),
            clave TEXT NOT NULL UNIQUE,
            turno_id INTEGER REFERENCES turnos (id),
            usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
            autorizo_id INTEGER REFERENCES usuarios (id),
            fecha INTEGER NOT NULL, dia TEXT NOT NULL,
            es_anulacion INTEGER NOT NULL CHECK (es_anulacion IN (0, 1)),
            motivo TEXT NOT NULL CHECK (length(motivo) > 0),
            repone INTEGER NOT NULL CHECK (repone IN (0, 1)),
            total INTEGER NOT NULL CHECK (total >= 0)
        ) STRICT;
        CREATE INDEX devoluciones_venta ON devoluciones (venta_id);
        CREATE INDEX devoluciones_dia ON devoluciones (dia);
        CREATE TABLE devolucion_lineas (
            id INTEGER PRIMARY KEY,
            devolucion_id INTEGER NOT NULL REFERENCES devoluciones (id),
            venta_linea_id INTEGER NOT NULL REFERENCES venta_lineas (id),
            cantidad_mil INTEGER NOT NULL CHECK (cantidad_mil > 0),
            monto INTEGER NOT NULL CHECK (monto >= 0)
        ) STRICT;
        CREATE INDEX devolucion_lineas_linea ON devolucion_lineas (venta_linea_id);
        CREATE INDEX devolucion_lineas_devolucion ON devolucion_lineas (devolucion_id);
        CREATE TABLE devolucion_pagos (
            id INTEGER PRIMARY KEY,
            devolucion_id INTEGER NOT NULL REFERENCES devoluciones (id),
            medio TEXT NOT NULL CHECK (medio IN ('Efectivo', 'Tarjeta', 'Transferencia', 'Fiado')),
            monto INTEGER NOT NULL CHECK (monto > 0),
            UNIQUE (devolucion_id, medio)
        ) STRICT;

        CREATE TABLE movimientos_caja (
            id INTEGER PRIMARY KEY,
            turno_id INTEGER NOT NULL REFERENCES turnos (id),
            fecha INTEGER NOT NULL,
            tipo TEXT NOT NULL CHECK (tipo IN ('Fondo', 'Venta', 'Ingreso', 'Retiro', 'Abono', 'Devolucion')),
            monto INTEGER NOT NULL,
            motivo TEXT,
            venta_id INTEGER REFERENCES ventas (id),
            usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
            CHECK ((tipo IN ('Retiro', 'Devolucion') AND monto <= 0) OR (tipo NOT IN ('Retiro', 'Devolucion') AND monto >= 0))
        ) STRICT;
        CREATE INDEX movimientos_caja_turno ON movimientos_caja (turno_id);

        CREATE TABLE movimientos_fiado (
            id INTEGER PRIMARY KEY,
            cliente_id INTEGER NOT NULL REFERENCES clientes (id),
            fecha INTEGER NOT NULL,
            tipo TEXT NOT NULL CHECK (tipo IN ('Compra', 'Abono', 'Devolucion')),
            monto INTEGER NOT NULL,
            medio TEXT,
            clave TEXT UNIQUE,
            venta_id INTEGER REFERENCES ventas (id),
            turno_id INTEGER REFERENCES turnos (id),
            usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
            CHECK ((tipo = 'Compra' AND monto > 0) OR (tipo <> 'Compra' AND monto < 0))
        ) STRICT;
        CREATE INDEX movimientos_fiado_cliente ON movimientos_fiado (cliente_id, fecha);

        CREATE TABLE movimientos_stock (
            id INTEGER PRIMARY KEY,
            producto_id INTEGER NOT NULL REFERENCES productos (id),
            fecha INTEGER NOT NULL,
            tipo TEXT NOT NULL CHECK (tipo IN ('Inicial', 'Venta', 'Devolucion', 'Compra', 'Ajuste', 'Merma', 'Importacion')),
            cantidad_mil INTEGER NOT NULL CHECK (cantidad_mil <> 0),
            saldo_mil INTEGER NOT NULL,
            costo INTEGER NOT NULL DEFAULT 0,
            motivo TEXT,
            venta_linea_id INTEGER REFERENCES venta_lineas (id),
            usuario_id INTEGER NOT NULL REFERENCES usuarios (id)
        ) STRICT;
        CREATE INDEX movimientos_stock_producto ON movimientos_stock (producto_id, id);
        CREATE INDEX movimientos_stock_linea ON movimientos_stock (venta_linea_id) WHERE venta_linea_id IS NOT NULL;
        CREATE INDEX movimientos_stock_fecha ON movimientos_stock (fecha);
        -- El stock del producto es solo el último saldo del libro: nadie más lo escribe.
        CREATE TRIGGER movimientos_stock_aplica AFTER INSERT ON movimientos_stock BEGIN
            SELECT RAISE(ABORT, 'saldo de stock no cuadra')
                WHERE NEW.saldo_mil <> NEW.cantidad_mil + (SELECT stock_mil FROM productos WHERE id = NEW.producto_id);
            UPDATE productos SET stock_mil = NEW.saldo_mil WHERE id = NEW.producto_id;
        END;

        CREATE TABLE lotes (
            id INTEGER PRIMARY KEY,
            producto_id INTEGER NOT NULL REFERENCES productos (id) ON DELETE CASCADE,
            vence TEXT NOT NULL,
            restante_mil INTEGER NOT NULL CHECK (restante_mil >= 0)
        ) STRICT;
        CREATE INDEX lotes_vence ON lotes (vence) WHERE restante_mil > 0;
        CREATE INDEX lotes_producto ON lotes (producto_id) WHERE restante_mil > 0;
        CREATE TABLE movimientos_lote (
            id INTEGER PRIMARY KEY,
            lote_id INTEGER NOT NULL REFERENCES lotes (id),
            movimiento_id INTEGER NOT NULL REFERENCES movimientos_stock (id),
            cantidad_mil INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX movimientos_lote_movimiento ON movimientos_lote (movimiento_id);

        CREATE TABLE proveedores (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL UNIQUE, contacto TEXT) STRICT;
        CREATE TABLE compras (
            id INTEGER PRIMARY KEY, proveedor_id INTEGER REFERENCES proveedores (id), clave TEXT NOT NULL UNIQUE,
            fecha INTEGER NOT NULL, documento TEXT, total INTEGER NOT NULL CHECK (total >= 0),
            usuario_id INTEGER NOT NULL REFERENCES usuarios (id)
        ) STRICT;
        CREATE TABLE compra_lineas (
            id INTEGER PRIMARY KEY, compra_id INTEGER NOT NULL REFERENCES compras (id),
            producto_id INTEGER NOT NULL REFERENCES productos (id),
            cantidad_mil INTEGER NOT NULL CHECK (cantidad_mil > 0), costo INTEGER NOT NULL CHECK (costo >= 0), vence TEXT
        ) STRICT;
        CREATE INDEX compra_lineas_compra ON compra_lineas (compra_id);

        CREATE TABLE ventas_espera (
            id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, fecha INTEGER NOT NULL, carrito TEXT NOT NULL,
            usuario_id INTEGER NOT NULL REFERENCES usuarios (id)
        ) STRICT;
        CREATE TABLE pedidos (
            venta_id INTEGER PRIMARY KEY REFERENCES ventas (id),
            dia TEXT NOT NULL, numero INTEGER NOT NULL, nombre TEXT,
            estado TEXT NOT NULL CHECK (estado IN ('EnPreparacion', 'Listo', 'Entregado')),
            UNIQUE (dia, numero)
        ) STRICT;

        CREATE TABLE acciones (
            id INTEGER PRIMARY KEY, fecha INTEGER NOT NULL,
            usuario_id INTEGER REFERENCES usuarios (id), autorizo_id INTEGER REFERENCES usuarios (id),
            accion TEXT NOT NULL, detalle TEXT NOT NULL
        ) STRICT;
        CREATE INDEX acciones_fecha ON acciones (fecha);
        """ + TriggersDeLibro();
}

using System.Globalization;
using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

/// <param name="Clave">Identifica este cobro. Si llega dos veces (doble clic, reintento), se devuelve la misma venta.</param>
public sealed record SolicitudCobro(
    string Clave, long TurnoId, Carrito Carrito, IReadOnlyList<PagoIngresado> Pagos,
    long? ClienteId = null, long? CotizacionId = null, string? NombrePedido = null);

public sealed record FiltroVentas(DateOnly? Desde = null, DateOnly? Hasta = null, string? Texto = null, long? ClienteId = null, long? AntesDeId = null, int Limite = 100);

public sealed record DevolverLinea(long LineaId, long CantidadMil);

public sealed class ServicioVentas(BaseDatos bd)
{
    // ---------- Cobrar ----------

    /// <summary>Guarda la venta completa en una sola transacción: líneas, pagos, caja, fiado, stock y pedido.</summary>
    public VentaDetalle Cobrar(Operador quien, SolicitudCobro s)
    {
        if (s.Carrito.Vacio) throw new ReglaException("Agrega al menos un producto antes de cobrar.");
        var id = bd.Escribir(cn =>
        {
            if (cn.Escalar<long?>("SELECT id FROM ventas WHERE clave = $c", ("c", s.Clave)) is { } yaCobrada) return yaCobrada;

            Acceso.Exigir(cn, quien, Permiso.Vender);
            ServicioTurnos.ExigirAbierto(cn, s.TurnoId);
            var ahora = bd.Ahora;
            var (costos, permitido) = Revisar(cn, ahora, quien, s);

            var c = s.Carrito;
            var cobro = Cobro.Calcular(c.Total, s.Pagos);
            if (!cobro.Completo) throw new ReglaException($"Faltan {Dinero.Formato(cobro.Falta)} para completar el pago.");
            var fiado = cobro.Pagos.FirstOrDefault(p => p.Medio == MedioPago.Fiado)?.Monto ?? 0;
            if (fiado > 0) RevisarFiado(cn, ahora, quien, s.ClienteId, fiado);

            cn.Ejecutar("UPDATE correlativos SET ultimo = ultimo + 1 WHERE nombre = 'venta'");
            var numero = cn.Escalar<long>("SELECT ultimo FROM correlativos WHERE nombre = 'venta'");
            var (neto, iva) = Iva.Desglosar(c.Total);
            var ventaId = cn.Insertar("""
                INSERT INTO ventas (numero, clave, turno_id, usuario_id, cliente_id, cotizacion_id, fecha, dia, subtotal, descuento, total, neto, iva, ajuste)
                VALUES ($num, $clave, $t, $u, $cli, $cot, $f, $dia, $sub, $desc, $tot, $neto, $iva, $aj)
                """, ("num", numero), ("clave", s.Clave), ("t", s.TurnoId), ("u", quien.UsuarioId), ("cli", s.ClienteId), ("cot", s.CotizacionId),
                ("f", ahora), ("dia", DateOnly.FromDateTime(ahora)), ("sub", c.Subtotal), ("desc", c.DescuentoTotal), ("tot", c.Total),
                ("neto", neto), ("iva", iva), ("aj", cobro.Ajuste));

            var general = c.RepartirDescuentoGeneral();
            for (var i = 0; i < c.Lineas.Count; i++) GuardarLinea(cn, ahora, quien, ventaId, c.Lineas[i], general[i], costos[i]);

            foreach (var p in cobro.Pagos)
                cn.Ejecutar("INSERT INTO pagos (venta_id, medio, monto, recibido, vuelto) VALUES ($v, $m, $monto, $r, $vu)",
                    ("v", ventaId), ("m", p.Medio), ("monto", p.Monto), ("r", p.Recibido), ("vu", p.Vuelto));
            if (cobro.Pagos.FirstOrDefault(p => p.Medio == MedioPago.Efectivo) is { Monto: > 0 } efectivo)
                ServicioTurnos.Anotar(cn, ahora, s.TurnoId, TipoMovimientoCaja.Venta, efectivo.Monto, null, ventaId, quien.UsuarioId);
            if (fiado > 0)
                cn.Ejecutar("INSERT INTO movimientos_fiado (cliente_id, fecha, tipo, monto, venta_id, turno_id, usuario_id) VALUES ($c, $f, 'Compra', $m, $v, $t, $u)",
                    ("c", s.ClienteId), ("f", ahora), ("m", fiado), ("v", ventaId), ("t", s.TurnoId), ("u", quien.UsuarioId));
            foreach (var (accion, detalle) in permitido) Acceso.Anotar(cn, ahora, quien, accion, $"Boleta N° {numero}. {detalle}");
            // Junto con la venta: si se corta la luz justo ahora, lo cobrado no vuelve a aparecer como pendiente.
            cn.Ejecutar("DELETE FROM ajustes WHERE clave = 'borrador.' || (SELECT caja_id FROM turnos WHERE id = $t)", ("t", s.TurnoId));
            if (ServicioAjustes.LeerNegocio(cn)?.Tiene(Capacidades.Pedidos) == true) CrearPedido(cn, ahora, ventaId, s.NombrePedido);
            return ventaId;
        });
        return Detalle(id);
    }

    /// <summary>
    /// Vuelve a leer los precios desde la base: lo que diga la pantalla no basta para vender más barato.
    /// Devuelve el costo de cada línea, que queda guardado para calcular la ganancia, y lo que se permitió fuera de
    /// lo normal, para anotarlo.
    /// </summary>
    private static (long[] Costos, List<(string Accion, string Detalle)> Permitido) Revisar(SqliteConnection cn, DateTime ahora, Operador quien, SolicitudCobro s)
    {
        var cotizada = s.CotizacionId is { } cotId ? CarritoCotizado(cn, cotId, ahora) : null;
        // Cada línea cotizada respalda una sola línea de la venta, y hasta la cantidad que se ofreció.
        var porUsar = cotizada?.Lineas.ToList() ?? [];
        var costos = new long[s.Carrito.Lineas.Count];
        var libre = ServicioAjustes.Leer(cn, ServicioAjustes.VentaLibre) == "1";
        var sinStock = ServicioAjustes.Leer(cn, ServicioAjustes.VenderSinStock) == "1";
        var pedido = new Dictionary<long, long>();
        var permitido = new List<(string, string)>();
        var cambios = new List<string>();

        for (var i = 0; i < costos.Length; i++)
        {
            var linea = s.Carrito.Lineas[i];
            if (linea.CantidadMil is <= 0 or > Cantidades.Maxima || (linea.Unidad == Unidad.Unidad && linea.CantidadMil % Cantidades.Una != 0))
                throw new ReglaException($"Revisa la cantidad de «{linea.Descripcion}».");
            if (linea.PrecioBase is < 0 or > Dinero.Maximo || linea.Agregados.Any(a => a.Precio is < 0 or > Dinero.Maximo))
                throw new ReglaException($"Revisa el precio de «{linea.Descripcion}».");
            var ofrecida = porUsar.FirstOrDefault(l => l.ProductoId == linea.ProductoId && l.PrecioBase == linea.PrecioBase
                && l.Descripcion == linea.Descripcion && l.CantidadMil >= linea.CantidadMil && l.Agregados.SequenceEqual(linea.Agregados));
            var pactada = ofrecida is not null && porUsar.Remove(ofrecida);

            if (linea.ProductoId is not { } productoId)
            {
                if (!libre && !pactada) throw new FaltaPermisoException(Permiso.CambiarPrecio, "La venta de productos sin registrar está apagada. Necesita el PIN del dueño.");
                Textos.Exigir(linea.Descripcion, 80, "Escribe qué estás vendiendo.");
                continue;
            }

            var p = cn.Uno("""
                SELECT p.nombre, p.precio, p.unidad, p.es_combo, p.activo
                FROM productos p WHERE p.id = $id
                """, f => new { Nombre = f.Texto("nombre"), Precio = f.Largo("precio"), Unidad = f.Enumerado<Unidad>("unidad"), Combo = f.Si("es_combo"), Activo = f.Si("activo") }, ("id", productoId));
            if (p is null || !p.Activo) throw new ReglaException($"«{linea.Descripcion}» ya no está a la venta. Quítalo para seguir.");
            if (p.Unidad != linea.Unidad) throw new ReglaException($"Cambió la forma de vender «{p.Nombre}». Quítalo y agrégalo de nuevo.");
            if (!pactada)
            {
                if (linea.PrecioBase != p.Precio) cambios.Add($"«{p.Nombre}» vale {Dinero.Formato(p.Precio)} y se cobra a {Dinero.Formato(linea.PrecioBase)}.");
                foreach (var a in linea.Agregados)
                    if (a.Id is null || cn.Escalar<long?>("SELECT precio FROM agregados WHERE id = $id AND activo = 1", ("id", a.Id)) != a.Precio)
                        cambios.Add($"Cambió el precio del agregado «{a.Nombre}».");
            }
            costos[i] = Costo(cn, productoId, p.Combo);
            foreach (var (id, mil) in Consumo(cn, productoId, p.Combo, linea.CantidadMil))
                pedido[id] = pedido.GetValueOrDefault(id) + mil;
        }

        if (!sinStock)
            foreach (var (id, mil) in pedido)
                if (cn.Uno("SELECT nombre, stock_mil, unidad FROM productos WHERE id = $id AND stock_mil < $m",
                        f => $"Solo quedan {Cantidades.Formato(Math.Max(0, f.Largo("stock_mil")), f.Enumerado<Unidad>("unidad"))} de «{f.Texto("nombre")}».", ("id", id), ("m", mil)) is { } aviso)
                    throw new ReglaException(aviso);

        if (cambios.Count > 0)
        {
            // Se muestran todos juntos: el dueño aprueba lo que ve, no solo el primero.
            var detalle = string.Join(" ", cambios.Take(4)) + (cambios.Count > 4 ? $" Y {cambios.Count - 4} más." : "");
            if (!Acceso.Puede(cn, quien, Permiso.CambiarPrecio))
                throw new FaltaPermisoException(Permiso.CambiarPrecio, $"{detalle} Cobrar otro precio necesita el PIN del dueño.");
            permitido.Add(("Precio distinto", detalle));
        }
        if (RevisarDescuento(cn, quien, s.Carrito, cotizada) is { } descuento) permitido.Add(("Descuento alto", descuento));
        return (costos, permitido);
    }

    /// <returns>Qué descuento se permitió, si pasa el tope de los cajeros.</returns>
    private static string? RevisarDescuento(SqliteConnection cn, Operador quien, Carrito c, Carrito? cotizada)
    {
        if (c.DescuentoTotal == 0) return null;
        if (cotizada is not null && c.Subtotal == cotizada.Subtotal && c.DescuentoTotal == cotizada.DescuentoTotal) return null;
        var maximo = long.Parse(ServicioAjustes.Leer(cn, ServicioAjustes.DescuentoCajero)!);
        // Se compara cada línea y también el total, para que el tope no se esquive repartiendo el descuento.
        // Cada descuento se redondea al peso, y esa diferencia no cuenta como pasarse.
        var excede = c.DescuentoTotal * 100 > c.Subtotal * maximo + 50 * (c.Lineas.Count + 1) || c.Lineas.Any(l => l.MontoDescuento * 100 > l.Bruto * maximo + 50);
        if (!excede) return null;
        var mayor = c.Lineas.Where(l => l.Bruto > 0).Select(l => l.MontoDescuento * 100 / l.Bruto).Append(c.DescuentoTotal * 100 / c.Subtotal).Max();
        var detalle = $"Descuento de {Dinero.Formato(c.DescuentoTotal)} sobre {Dinero.Formato(c.Subtotal)}"
            + (c.Lineas.Count > 1 ? $" (hasta {mayor} % en un producto)." : $" ({mayor} %).");
        return Acceso.Puede(cn, quien, Permiso.DescuentoMayor) ? detalle
            : throw new FaltaPermisoException(Permiso.DescuentoMayor, $"{detalle} Más del {maximo} % necesita el PIN del dueño.");
    }

    private static void RevisarFiado(SqliteConnection cn, DateTime ahora, Operador quien, long? clienteId, long monto)
    {
        if (clienteId is not { } id) throw new ReglaException("Elige a qué cliente se le fía.");
        var (saldo, limite) = ServicioClientes.Credito(cn, id);
        if (saldo + monto <= limite) return;
        try { Acceso.Exigir(cn, quien, Permiso.FiadoSobreLimite); }
        catch (FaltaPermisoException)
        {
            throw new FaltaPermisoException(Permiso.FiadoSobreLimite,
                $"Ya debe {Dinero.Formato(saldo)} y su límite es {Dinero.Formato(limite)}. Fiarle esta compra necesita el PIN del dueño.");
        }
        Acceso.Anotar(cn, ahora, quien, "Fiado sobre el límite", $"Cliente {id}: {Dinero.Formato(monto)}");
    }

    private static long Costo(SqliteConnection cn, long productoId, bool combo) => combo
        ? cn.Consultar("SELECT i.costo, ci.cantidad_mil FROM combo_items ci JOIN productos i ON i.id = ci.producto_id WHERE ci.combo_id = $p",
            f => Cantidades.Importe(f.Largo("costo"), f.Largo("cantidad_mil")), ("p", productoId)).Sum()
        : cn.Escalar<long>("SELECT costo FROM productos WHERE id = $p", ("p", productoId));

    /// <summary>Qué productos salen del stock al vender: el mismo, o los que forman el combo.</summary>
    private static List<(long Id, long Mil)> Consumo(SqliteConnection cn, long productoId, bool combo, long mil) => cn.Consultar(combo
            ? "SELECT i.id, ci.cantidad_mil AS mil FROM combo_items ci JOIN productos i ON i.id = ci.producto_id WHERE ci.combo_id = $p AND i.controla_stock = 1"
            : "SELECT id, 1000 AS mil FROM productos WHERE id = $p AND controla_stock = 1",
        f => (f.Largo("id"), (long)((Int128)f.Largo("mil") * mil / Cantidades.Una)), ("p", productoId));

    private static void GuardarLinea(SqliteConnection cn, DateTime ahora, Operador quien, long ventaId, LineaCarrito l, long descuentoGeneral, long costo)
    {
        var descuento = l.MontoDescuento + descuentoGeneral;
        var lineaId = cn.Insertar("""
            INSERT INTO venta_lineas (venta_id, producto_id, descripcion, unidad, cantidad_mil, precio, costo, bruto, descuento, total, agregados, nota)
            VALUES ($v, $p, $d, $un, $q, $precio, $costo, $b, $desc, $t, $ag, $nota)
            """, ("v", ventaId), ("p", l.ProductoId), ("d", Textos.Limpiar(l.Descripcion, 80)), ("un", l.Unidad), ("q", l.CantidadMil),
            ("precio", l.PrecioUnitario), ("costo", costo), ("b", l.Bruto), ("desc", descuento), ("t", l.Bruto - descuento),
            ("ag", l.Agregados.Count == 0 ? null : string.Join(", ", l.Agregados.Select(a => a.Nombre))),
            ("nota", string.IsNullOrWhiteSpace(l.Nota) ? null : Textos.Limpiar(l.Nota, 80)));
        if (l.ProductoId is not { } productoId) return;
        var combo = cn.Escalar<long>("SELECT es_combo FROM productos WHERE id = $p", ("p", productoId)) != 0;
        foreach (var (id, mil) in Consumo(cn, productoId, combo, l.CantidadMil))
            LibroStock.Mover(cn, ahora, quien.UsuarioId, id, TipoMovimientoStock.Venta, -mil, ventaLineaId: lineaId);
    }

    // ---------- Consultar ----------

    public VentaDetalle Detalle(long id) => bd.Leer(cn =>
    {
        var lineas = cn.Consultar("""
            SELECT l.*, coalesce((SELECT sum(cantidad_mil) FROM devolucion_lineas d WHERE d.venta_linea_id = l.id), 0) AS devuelta
            FROM venta_lineas l WHERE l.venta_id = $v ORDER BY l.id
            """, f => new LineaVenta(f.Largo("id"), f.LargoONulo("producto_id"), f.Texto("descripcion"), f.Enumerado<Unidad>("unidad"),
            f.Largo("cantidad_mil"), f.Largo("precio"), f.Largo("bruto"), f.Largo("descuento"), f.Largo("total"), f.Largo("devuelta"),
            f.TextoONulo("agregados"), f.TextoONulo("nota")), ("v", id));
        var pagos = cn.Consultar("SELECT * FROM pagos WHERE venta_id = $v ORDER BY id",
            f => new PagoCalculado(f.Enumerado<MedioPago>("medio"), f.Largo("monto"), f.Largo("recibido"), f.Largo("vuelto")), ("v", id));
        var devoluciones = cn.Consultar("SELECT d.*, u.nombre AS usuario FROM devoluciones d JOIN usuarios u ON u.id = d.usuario_id WHERE d.venta_id = $v ORDER BY d.id",
            f => new DevolucionHecha(f.Largo("id"), f.Fecha("fecha"), f.Si("es_anulacion"), f.Texto("motivo"), f.Largo("total"), [], f.Texto("usuario")), ("v", id))
            .Select(d => d with
            {
                Medios = cn.Consultar("SELECT medio, monto FROM devolucion_pagos WHERE devolucion_id = $d ORDER BY id",
                    f => (f.Enumerado<MedioPago>("medio"), f.Largo("monto")), ("d", d.Id)),
            }).ToList();
        return cn.Uno("""
            SELECT v.*, u.nombre AS usuario, k.nombre AS caja, c.nombre AS cliente, p.numero AS pedido
            FROM ventas v JOIN usuarios u ON u.id = v.usuario_id JOIN turnos t ON t.id = v.turno_id JOIN cajas k ON k.id = t.caja_id
            LEFT JOIN clientes c ON c.id = v.cliente_id LEFT JOIN pedidos p ON p.venta_id = v.id WHERE v.id = $v
            """, f => new VentaDetalle(f.Largo("id"), f.Largo("numero"), f.Fecha("fecha"), f.Largo("subtotal"), f.Largo("descuento"), f.Largo("total"),
            f.Largo("neto"), f.Largo("iva"), f.Largo("ajuste"), f.Texto("usuario"), f.Texto("caja"), f.LargoONulo("cliente_id"), f.TextoONulo("cliente"),
            (int?)f.LargoONulo("pedido"), lineas, pagos, devoluciones), ("v", id)) ?? throw new ReglaException("Esa venta no existe.");
    });

    public IReadOnlyList<VentaResumen> Buscar(FiltroVentas filtro) => bd.Leer(cn =>
    {
        var texto = Textos.Normalizar(filtro.Texto).TrimStart('#');
        var esNumero = texto.Length is > 0 and < 10 && texto.All(char.IsAsciiDigit);
        var porTexto = texto.Length == 0 ? "" : esNumero
            ? "AND v.numero = $num"
            : """
              AND (v.cliente_id IN (SELECT id FROM clientes WHERE busqueda LIKE $t ESCAPE '\')
                OR v.id IN (SELECT venta_id FROM venta_lineas WHERE producto_id IN (SELECT id FROM productos WHERE busqueda LIKE $t ESCAPE '\')))
              """;
        return cn.Consultar($"""
            SELECT v.id, v.numero, v.fecha, v.total, c.nombre AS cliente, u.nombre AS usuario,
                (SELECT group_concat(medio, ',') FROM pagos WHERE venta_id = v.id) AS medios,
                coalesce((SELECT sum(total) FROM devoluciones WHERE venta_id = v.id), 0) AS devuelto,
                EXISTS (SELECT 1 FROM devoluciones WHERE venta_id = v.id AND es_anulacion = 1) AS anulada
            FROM ventas v JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN clientes c ON c.id = v.cliente_id
            WHERE ($antes IS NULL OR v.id < $antes) AND ($cli IS NULL OR v.cliente_id = $cli)
              {(filtro.Desde is null ? "" : "AND v.dia >= $desde")} {(filtro.Hasta is null ? "" : "AND v.dia <= $hasta")} {porTexto}
            ORDER BY v.id DESC LIMIT $n
            """, f => new VentaResumen(f.Largo("id"), f.Largo("numero"), f.Fecha("fecha"), f.Largo("total"), f.Largo("devuelto"), f.Si("anulada"),
            f.TextoONulo("cliente"), string.Join(" + ", (f.TextoONulo("medios") ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries)), f.Texto("usuario")),
            ("antes", filtro.AntesDeId), ("cli", filtro.ClienteId), ("desde", filtro.Desde), ("hasta", filtro.Hasta),
            ("num", esNumero ? long.Parse(texto, CultureInfo.InvariantCulture) : null),
            ("t", $"%{ServicioCatalogo.Escapar(texto)}%"), ("n", filtro.Limite));
    });

    // ---------- Anular y devolver ----------

    /// <summary>
    /// Anula lo que quede de la venta, o devuelve solo las líneas indicadas. La venta original no se toca:
    /// se agrega una devolución que mueve stock, caja y fiado en sentido contrario.
    /// </summary>
    /// <param name="lineas">Nulo para anular completa.</param>
    public VentaDetalle Devolver(Operador quien, string clave, long ventaId, long? turnoId, string motivo, bool vuelveAlStock, IReadOnlyList<DevolverLinea>? lineas = null)
    {
        motivo = Textos.Exigir(motivo, 120, "Escribe el motivo.");
        bd.Escribir(cn =>
        {
            if (cn.Escalar<long>("SELECT count(*) FROM devoluciones WHERE clave = $c", ("c", clave)) > 0) return;
            Acceso.Exigir(cn, quien, Permiso.Anular);
            var vendidas = cn.Consultar("""
                SELECT l.id, l.descripcion, l.cantidad_mil, l.total, l.unidad,
                    coalesce((SELECT sum(cantidad_mil) FROM devolucion_lineas d WHERE d.venta_linea_id = l.id), 0) AS devuelta
                FROM venta_lineas l WHERE l.venta_id = $v ORDER BY l.id
                """, f => (Id: f.Largo("id"), Nombre: f.Texto("descripcion"), Cantidad: f.Largo("cantidad_mil"), Total: f.Largo("total"),
                Unidad: f.Enumerado<Unidad>("unidad"), Devuelta: f.Largo("devuelta")), ("v", ventaId));
            if (vendidas.Count == 0) throw new ReglaException("Esa venta no existe.");
            var pedidas = lineas is null
                ? vendidas.Where(l => l.Devuelta < l.Cantidad).Select(l => new DevolverLinea(l.Id, l.Cantidad - l.Devuelta)).ToList()
                : lineas.Where(l => l.CantidadMil > 0).GroupBy(l => l.LineaId).Select(g => new DevolverLinea(g.Key, g.Sum(l => l.CantidadMil))).ToList();
            if (pedidas.Count == 0)
                throw new ReglaException(lineas is null ? "Esta venta ya estaba anulada o devuelta completa." : "Elige al menos un producto para devolver.");

            var partes = pedidas.Select(d =>
            {
                var l = vendidas.FirstOrDefault(v => v.Id == d.LineaId);
                if (l.Id == 0) throw new ReglaException("Ese producto no es de esta venta.");
                if (l.Unidad == Unidad.Unidad && d.CantidadMil % Cantidades.Una != 0) throw new ReglaException($"Revisa la cantidad de «{l.Nombre}».");
                return (Linea: l, d.CantidadMil, Monto: Devolucion.Monto(l.Total, l.Cantidad, l.Devuelta, d.CantidadMil));
            }).ToList();
            var todo = vendidas.All(l => l.Devuelta + pedidas.Where(p => p.LineaId == l.Id).Sum(p => p.CantidadMil) >= l.Cantidad);
            var total = partes.Sum(p => p.Monto);

            var saldos = cn.Consultar("""
                SELECT p.medio, p.monto, coalesce((SELECT sum(dp.monto) FROM devolucion_pagos dp JOIN devoluciones d ON d.id = dp.devolucion_id
                    WHERE d.venta_id = p.venta_id AND dp.medio = p.medio), 0) AS devuelto
                FROM pagos p WHERE p.venta_id = $v
                """, f => new SaldoMedio(f.Enumerado<MedioPago>("medio"), f.Largo("monto"), f.Largo("devuelto")), ("v", ventaId));
            var medios = Devolucion.Repartir(total, saldos, todo);
            var efectivo = medios.FirstOrDefault(m => m.Medio == MedioPago.Efectivo).Monto;
            if (efectivo > 0)
            {
                if (turnoId is null) throw new ReglaException("Abre la caja para devolver el efectivo.");
                ServicioTurnos.ExigirAbierto(cn, turnoId.Value);
                ServicioTurnos.ExigirEfectivo(cn, turnoId.Value, efectivo);
            }

            var ahora = bd.Ahora;
            var id = cn.Insertar("""
                INSERT INTO devoluciones (venta_id, clave, turno_id, usuario_id, autorizo_id, fecha, dia, es_anulacion, motivo, repone, total)
                VALUES ($v, $c, $t, $u, $a, $f, $dia, $an, $m, $r, $tot)
                """, ("v", ventaId), ("c", clave), ("t", turnoId), ("u", quien.UsuarioId), ("a", quien.AutorizadoPor), ("f", ahora),
                ("dia", DateOnly.FromDateTime(ahora)), ("an", lineas is null), ("m", motivo), ("r", vuelveAlStock), ("tot", total));
            foreach (var p in partes)
            {
                cn.Ejecutar("INSERT INTO devolucion_lineas (devolucion_id, venta_linea_id, cantidad_mil, monto) VALUES ($d, $l, $q, $m)",
                    ("d", id), ("l", p.Linea.Id), ("q", p.CantidadMil), ("m", p.Monto));
                if (vuelveAlStock) Reponer(cn, ahora, quien.UsuarioId, p.Linea.Id, p.Linea.Cantidad, p.CantidadMil);
            }
            foreach (var (medio, monto) in medios)
                cn.Ejecutar("INSERT INTO devolucion_pagos (devolucion_id, medio, monto) VALUES ($d, $m, $monto)", ("d", id), ("m", medio), ("monto", monto));

            var numero = cn.Escalar<long>("SELECT numero FROM ventas WHERE id = $v", ("v", ventaId));
            if (efectivo > 0)
                ServicioTurnos.Anotar(cn, ahora, turnoId!.Value, TipoMovimientoCaja.Devolucion, -efectivo, $"Boleta N° {numero}: {motivo}", ventaId, quien.UsuarioId);
            if (medios.FirstOrDefault(m => m.Medio == MedioPago.Fiado).Monto is > 0 and var rebaja)
                cn.Ejecutar("""
                    INSERT INTO movimientos_fiado (cliente_id, fecha, tipo, monto, venta_id, turno_id, usuario_id)
                    SELECT cliente_id, $f, 'Devolucion', $m, id, $t, $u FROM ventas WHERE id = $v
                    """, ("f", ahora), ("m", -rebaja), ("t", turnoId), ("u", quien.UsuarioId), ("v", ventaId));
            if (todo) cn.Ejecutar("UPDATE pedidos SET estado = 'Entregado' WHERE venta_id = $v", ("v", ventaId));
            Acceso.Anotar(cn, ahora, quien, lineas is null ? "Anulación" : "Devolución", $"Boleta N° {numero} por {Dinero.Formato(total)}. {motivo}");
        });
        return Detalle(ventaId);
    }

    /// <summary>Devuelve al stock la parte proporcional de lo que salió con esa línea (también en combos).</summary>
    private static void Reponer(SqliteConnection cn, DateTime ahora, long usuarioId, long lineaId, long vendidaMil, long devolverMil)
    {
        var movimientos = cn.Consultar(
            "SELECT producto_id, -sum(CASE WHEN tipo = 'Venta' THEN cantidad_mil ELSE 0 END) AS salio, sum(CASE WHEN tipo = 'Devolucion' THEN cantidad_mil ELSE 0 END) AS volvio FROM movimientos_stock WHERE venta_linea_id = $l GROUP BY producto_id",
            f => (Producto: f.Largo("producto_id"), Salio: f.Largo("salio"), Volvio: f.Largo("volvio")), ("l", lineaId));
        foreach (var m in movimientos)
        {
            var vuelve = Math.Min((long)((Int128)m.Salio * devolverMil / vendidaMil), m.Salio - m.Volvio);
            LibroStock.Mover(cn, ahora, usuarioId, m.Producto, TipoMovimientoStock.Devolucion, vuelve, ventaLineaId: lineaId);
        }
    }

    // ---------- En espera ----------

    public void DejarEnEspera(Operador quien, string? nombre, Carrito carrito) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Vender);
        if (carrito.Vacio) throw new ReglaException("No hay nada que dejar en espera.");
        nombre = Textos.Limpiar(nombre, 40);
        cn.Ejecutar("INSERT INTO ventas_espera (nombre, fecha, carrito, usuario_id) VALUES ($n, $f, $c, $u)",
            ("n", nombre.Length == 0 ? $"Venta de las {bd.Ahora:HH:mm}" : nombre), ("f", bd.Ahora), ("c", carrito.AJson()), ("u", quien.UsuarioId));
    });

    public IReadOnlyList<VentaEnEspera> EnEspera() => bd.Leer(cn => cn.Consultar("SELECT * FROM ventas_espera ORDER BY id",
        f => new VentaEnEspera(f.Largo("id"), f.Texto("nombre"), f.Fecha("fecha"), Carrito.DesdeJson(f.Texto("carrito")))));

    /// <summary>Saca la venta de la espera con los precios de hoy.</summary>
    public Carrito Retomar(long id) => bd.Escribir(cn =>
    {
        var json = cn.Escalar<string>("SELECT carrito FROM ventas_espera WHERE id = $id", ("id", id)) ?? throw new ReglaException("Esa venta ya se retomó.");
        cn.Ejecutar("DELETE FROM ventas_espera WHERE id = $id", ("id", id));
        var carrito = Carrito.DesdeJson(json);
        ActualizarPrecios(cn, carrito);
        return carrito;
    });

    private static void ActualizarPrecios(SqliteConnection cn, Carrito carrito)
    {
        foreach (var linea in carrito.Lineas.Where(l => l.ProductoId is not null).ToList())
        {
            var precio = cn.Escalar<long?>("SELECT precio FROM productos WHERE id = $id AND activo = 1 AND unidad = $u", ("id", linea.ProductoId), ("u", linea.Unidad));
            if (precio is null) carrito.Lineas.Remove(linea);
            else linea.PrecioBase = precio.Value;
        }
    }

    public void BorrarEnEspera(long id) => bd.Escribir(cn => cn.Ejecutar("DELETE FROM ventas_espera WHERE id = $id", ("id", id)));

    /// <summary>La venta a medio armar se guarda sola: si se corta la luz, vuelve al abrir la app.</summary>
    public void GuardarBorrador(long cajaId, Carrito? carrito) => bd.Escribir(cn =>
    {
        if (carrito is null || carrito.Vacio) cn.Ejecutar("DELETE FROM ajustes WHERE clave = $c", ("c", $"borrador.{cajaId}"));
        else ServicioAjustes.Guardar(cn, $"borrador.{cajaId}", carrito.AJson());
    });

    public Carrito? Borrador(long cajaId) => bd.Leer(cn =>
    {
        if (ServicioAjustes.Leer(cn, $"borrador.{cajaId}") is not { } json) return null;
        var carrito = Carrito.DesdeJson(json);
        ActualizarPrecios(cn, carrito);
        return carrito.Vacio ? null : carrito;
    });

    // ---------- Cotizaciones ----------

    public Cotizacion Cotizar(Operador quien, string? cliente, Carrito carrito, int diasValidez = 15)
    {
        if (carrito.Vacio) throw new ReglaException("Agrega productos antes de cotizar.");
        var id = bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.Vender);
            var (_, permitido) = Revisar(cn, bd.Ahora, quien, new SolicitudCobro("", 0, carrito, []));
            cn.Ejecutar("UPDATE correlativos SET ultimo = ultimo + 1 WHERE nombre = 'cotizacion'");
            var numero = cn.Escalar<long>("SELECT ultimo FROM correlativos WHERE nombre = 'cotizacion'");
            foreach (var (accion, detalle) in permitido) Acceso.Anotar(cn, bd.Ahora, quien, accion, $"Cotización N° {numero}. {detalle}");
            return cn.Insertar("""
                INSERT INTO cotizaciones (numero, fecha, valida_hasta, cliente, carrito, usuario_id)
                VALUES ((SELECT ultimo FROM correlativos WHERE nombre = 'cotizacion'), $f, $v, $c, $j, $u)
                """, ("f", bd.Ahora), ("v", DateOnly.FromDateTime(bd.Ahora).AddDays(Math.Clamp(diasValidez, 1, 180))),
                ("c", Textos.Limpiar(cliente, 60)), ("j", carrito.AJson()), ("u", quien.UsuarioId));
        });
        return Cotizaciones().First(c => c.Id == id);
    }

    /// <summary>Los precios ofrecidos valen hasta la fecha de la cotización; después se vuelve a los de hoy (nulo).</summary>
    private static Carrito? CarritoCotizado(SqliteConnection cn, long id, DateTime ahora)
    {
        var fila = cn.Uno("SELECT carrito, valida_hasta FROM cotizaciones WHERE id = $id AND NOT EXISTS (SELECT 1 FROM ventas WHERE cotizacion_id = $id)",
            f => new { Json = f.Texto("carrito"), Hasta = f.Dia("valida_hasta") }, ("id", id)) ?? throw new ReglaException("Esa cotización ya se convirtió en venta.");
        return fila.Hasta < DateOnly.FromDateTime(ahora) ? null : Carrito.DesdeJson(fila.Json);
    }

    /// <summary>Carga una cotización para venderla. Si venció, trae los precios de hoy y lo avisa.</summary>
    public (Carrito Carrito, bool Vencida) AbrirCotizacion(long id) => bd.Leer(cn =>
    {
        if (CarritoCotizado(cn, id, bd.Ahora) is { } vigente) return (vigente, false);
        var carrito = Carrito.DesdeJson(cn.Escalar<string>("SELECT carrito FROM cotizaciones WHERE id = $id", ("id", id))!);
        ActualizarPrecios(cn, carrito);
        return (carrito, true);
    });

    public IReadOnlyList<Cotizacion> Cotizaciones() => bd.Leer(cn => cn.Consultar(
        "SELECT c.*, v.numero AS venta FROM cotizaciones c LEFT JOIN ventas v ON v.cotizacion_id = c.id ORDER BY c.id DESC LIMIT 200",
        f => new Cotizacion(f.Largo("id"), f.Largo("numero"), f.Fecha("fecha"), f.Dia("valida_hasta"), f.Texto("cliente"),
            Carrito.DesdeJson(f.Texto("carrito")), f.LargoONulo("venta"))));

    // ---------- Pedidos ----------

    private static void CrearPedido(SqliteConnection cn, DateTime ahora, long ventaId, string? nombre)
    {
        var dia = DateOnly.FromDateTime(ahora);
        nombre = Textos.Limpiar(nombre, 30);
        cn.Ejecutar("INSERT INTO pedidos VALUES ($v, $d, (SELECT coalesce(max(numero), 0) + 1 FROM pedidos WHERE dia = $d), $n, 'EnPreparacion')",
            ("v", ventaId), ("d", dia), ("n", nombre.Length == 0 ? null : nombre));
    }

    /// <summary>Pedidos de hoy, más los de ayer que quedaron sin entregar (un carrito cierra pasada la medianoche).</summary>
    public IReadOnlyList<Pedido> Pedidos() => bd.Leer(cn => cn.Consultar("""
        SELECT p.*, v.fecha FROM pedidos p JOIN ventas v ON v.id = p.venta_id
        WHERE (p.dia = $hoy OR (p.dia >= $ayer AND p.estado <> 'Entregado')) AND NOT EXISTS (SELECT 1 FROM devoluciones d WHERE d.venta_id = v.id AND d.es_anulacion = 1) ORDER BY v.id
        """, f => (Id: f.Largo("venta_id"), Numero: f.Entero("numero"), Nombre: f.TextoONulo("nombre"), Estado: f.Enumerado<EstadoPedido>("estado"), Fecha: f.Fecha("fecha")),
        ("hoy", DateOnly.FromDateTime(bd.Ahora)), ("ayer", DateOnly.FromDateTime(bd.Ahora).AddDays(-1)))
        .Select(p => new Pedido(p.Id, p.Numero, p.Nombre, p.Estado, p.Fecha, cn.Consultar(
            "SELECT * FROM venta_lineas WHERE venta_id = $v ORDER BY id", f =>
                $"{Cantidades.Formato(f.Largo("cantidad_mil"))} × {f.Texto("descripcion")}"
                + (f.TextoONulo("agregados") is { } a ? $" + {a}" : "") + (f.TextoONulo("nota") is { } n ? $" ({n})" : ""), ("v", p.Id))))
        .ToList());

    public void CambiarEstado(Operador quien, long ventaId, EstadoPedido estado) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Vender);
        // Al entregar, el nombre de quien pidió ya no hace falta y no se guarda.
        cn.Ejecutar("UPDATE pedidos SET estado = $e, nombre = CASE WHEN $e = 'Entregado' THEN NULL ELSE nombre END WHERE venta_id = $v", ("e", estado), ("v", ventaId));
    });
}

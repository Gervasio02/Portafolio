using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

/// <summary>Único lugar que escribe en el libro de stock y en los lotes con vencimiento.</summary>
internal static class LibroStock
{
    public static void Mover(SqliteConnection cn, DateTime ahora, long usuarioId, long productoId, TipoMovimientoStock tipo,
        long cantidadMil, long costo = 0, string? motivo = null, long? ventaLineaId = null, long? loteId = null)
    {
        if (cantidadMil == 0) return;
        var saldo = cn.Escalar<long>("SELECT stock_mil FROM productos WHERE id = $p", ("p", productoId)) + cantidadMil;
        var id = cn.Insertar("""
            INSERT INTO movimientos_stock (producto_id, fecha, tipo, cantidad_mil, saldo_mil, costo, motivo, venta_linea_id, usuario_id)
            VALUES ($p, $f, $t, $c, $s, $costo, $m, $l, $u)
            """, ("p", productoId), ("f", ahora), ("t", tipo), ("c", cantidadMil), ("s", saldo), ("costo", costo),
            ("m", motivo), ("l", ventaLineaId), ("u", usuarioId));

        if (cantidadMil < 0) SacarDeLotes(cn, id, productoId, -cantidadMil, loteId);
        else if (tipo == TipoMovimientoStock.Devolucion && ventaLineaId is not null) VolverALotes(cn, id, productoId, cantidadMil, ventaLineaId.Value);
    }

    /// <summary>Sale primero lo que vence antes, salvo que se indique un lote.</summary>
    private static void SacarDeLotes(SqliteConnection cn, long movimientoId, long productoId, long cantidadMil, long? loteId)
    {
        var lotes = cn.Consultar(
            "SELECT id, restante_mil FROM lotes WHERE producto_id = $p AND restante_mil > 0 AND ($l IS NULL OR id = $l) ORDER BY vence, id",
            f => (Id: f.Largo("id"), Restante: f.Largo("restante_mil")), ("p", productoId), ("l", loteId));
        foreach (var lote in lotes)
        {
            var parte = Math.Min(lote.Restante, cantidadMil);
            MoverLote(cn, lote.Id, movimientoId, -parte);
            cantidadMil -= parte;
            if (cantidadMil == 0) return;
        }
    }

    private static void VolverALotes(SqliteConnection cn, long movimientoId, long productoId, long cantidadMil, long ventaLineaId)
    {
        var usados = cn.Consultar("""
            SELECT ml.lote_id, -sum(ml.cantidad_mil) AS usado
            FROM movimientos_lote ml JOIN movimientos_stock ms ON ms.id = ml.movimiento_id
            WHERE ms.venta_linea_id = $l AND ms.producto_id = $p
            GROUP BY ml.lote_id HAVING usado > 0 ORDER BY ml.lote_id DESC
            """, f => (Id: f.Largo("lote_id"), Usado: f.Largo("usado")), ("l", ventaLineaId), ("p", productoId));
        foreach (var lote in usados)
        {
            var parte = Math.Min(lote.Usado, cantidadMil);
            MoverLote(cn, lote.Id, movimientoId, parte);
            cantidadMil -= parte;
            if (cantidadMil == 0) return;
        }
    }

    public static void MoverLote(SqliteConnection cn, long loteId, long movimientoId, long cantidadMil)
    {
        cn.Ejecutar("UPDATE lotes SET restante_mil = restante_mil + $c WHERE id = $id", ("c", cantidadMil), ("id", loteId));
        cn.Ejecutar("INSERT INTO movimientos_lote (lote_id, movimiento_id, cantidad_mil) VALUES ($l, $m, $c)",
            ("l", loteId), ("m", movimientoId), ("c", cantidadMil));
    }
}

public sealed record LineaCompra(long ProductoId, long CantidadMil, long Costo, DateOnly? Vence);

public sealed class ServicioInventario(BaseDatos bd)
{
    /// <summary>Corrige el stock al valor contado. Queda en el libro la diferencia y el motivo.</summary>
    public void Ajustar(Operador quien, long productoId, long contadoMil, string motivo)
    {
        motivo = Textos.Exigir(motivo, 120, "Escribe por qué cambias el stock.");
        if (contadoMil is < 0 or > Cantidades.Maxima) throw new ReglaException("Revisa la cantidad contada.");
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.AjustarStock);
            var (nombre, stock, unidad) = Datos(cn, productoId);
            LibroStock.Mover(cn, bd.Ahora, quien.UsuarioId, productoId, TipoMovimientoStock.Ajuste, contadoMil - stock, motivo: motivo);
            Acceso.Anotar(cn, bd.Ahora, quien, "Ajuste de stock",
                $"{nombre}: de {Cantidades.Formato(stock, unidad)} a {Cantidades.Formato(contadoMil, unidad)}. {motivo}");
        });
    }

    public void Merma(Operador quien, long productoId, long cantidadMil, string motivo, long? loteId = null)
    {
        motivo = Textos.Exigir(motivo, 120, "Escribe por qué se perdió.");
        if (cantidadMil is <= 0 or > Cantidades.Maxima) throw new ReglaException("Escribe cuánto se perdió.");
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.AjustarStock);
            var (nombre, _, unidad) = Datos(cn, productoId);
            var costo = cn.Escalar<long>("SELECT costo FROM productos WHERE id = $p", ("p", productoId));
            LibroStock.Mover(cn, bd.Ahora, quien.UsuarioId, productoId, TipoMovimientoStock.Merma, -cantidadMil, costo, motivo, loteId: loteId);
            Acceso.Anotar(cn, bd.Ahora, quien, "Merma", $"{nombre}: {Cantidades.Formato(cantidadMil, unidad)}. {motivo}");
        });
    }

    private static (string Nombre, long Stock, Unidad Unidad) Datos(SqliteConnection cn, long productoId) =>
        cn.Consultar("SELECT nombre, stock_mil, unidad, controla_stock FROM productos WHERE id = $p AND activo = 1", f =>
            f.Si("controla_stock")
                ? (f.Texto("nombre"), f.Largo("stock_mil"), f.Enumerado<Unidad>("unidad"))
                : throw new ReglaException("Este producto no lleva stock. Puedes activarlo al editar el producto."), ("p", productoId))
            .Cast<(string, long, Unidad)?>().FirstOrDefault() ?? throw new ReglaException("Ese producto ya no existe.");

    /// <summary>Registra una compra: suma stock, actualiza el costo y guarda los vencimientos.</summary>
    /// <param name="clave">Identifica esta compra; repetirla (doble clic) no la registra dos veces.</param>
    public void Comprar(Operador quien, string clave, string? proveedor, string? documento, IReadOnlyList<LineaCompra> lineas)
    {
        if (lineas.Count == 0) throw new ReglaException("Agrega al menos un producto a la compra.");
        if (lineas.Any(l => l.CantidadMil is <= 0 or > Cantidades.Maxima)) throw new ReglaException("Revisa las cantidades: hay un producto en cero.");
        if (lineas.Any(l => l.Costo is < 0 or > Dinero.Maximo)) throw new ReglaException("Revisa los costos de la compra.");
        proveedor = Textos.Limpiar(proveedor, 60);
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.AjustarStock);
            if (cn.Escalar<long>("SELECT count(*) FROM compras WHERE clave = $c", ("c", clave)) > 0) return;
            long? proveedorId = null;
            if (proveedor.Length > 0)
            {
                cn.Ejecutar("INSERT INTO proveedores (nombre) VALUES ($n) ON CONFLICT (nombre) DO NOTHING", ("n", proveedor));
                proveedorId = cn.Escalar<long>("SELECT id FROM proveedores WHERE nombre = $n", ("n", proveedor));
            }
            var total = lineas.Sum(l => Cantidades.Importe(l.Costo, l.CantidadMil));
            var compraId = cn.Insertar("INSERT INTO compras (proveedor_id, clave, fecha, documento, total, usuario_id) VALUES ($p, $c, $f, $d, $t, $u)",
                ("p", proveedorId), ("c", clave), ("f", bd.Ahora), ("d", Textos.Limpiar(documento, 40)), ("t", total), ("u", quien.UsuarioId));
            foreach (var l in lineas)
            {
                cn.Ejecutar("INSERT INTO compra_lineas (compra_id, producto_id, cantidad_mil, costo, vence) VALUES ($c, $p, $q, $costo, $v)",
                    ("c", compraId), ("p", l.ProductoId), ("q", l.CantidadMil), ("costo", l.Costo), ("v", l.Vence));
                if (l.Costo > 0) cn.Ejecutar("UPDATE productos SET costo = $c WHERE id = $p", ("c", l.Costo), ("p", l.ProductoId));
                cn.Ejecutar("UPDATE productos SET controla_stock = 1 WHERE id = $p", ("p", l.ProductoId));
                LibroStock.Mover(cn, bd.Ahora, quien.UsuarioId, l.ProductoId, TipoMovimientoStock.Compra, l.CantidadMil, l.Costo,
                    proveedor.Length > 0 ? $"a {proveedor}" : "");
                if (l.Vence is { } vence)
                    cn.Ejecutar("INSERT INTO lotes (producto_id, vence, restante_mil) VALUES ($p, $v, $q)",
                        ("p", l.ProductoId), ("v", vence), ("q", l.CantidadMil));
            }
            Acceso.Anotar(cn, bd.Ahora, quien, "Compra", $"{lineas.Count} productos por {Dinero.Formato(total)}");
        });
    }

    public IReadOnlyList<Proveedor> Proveedores() => bd.Leer(cn =>
        cn.Consultar("SELECT * FROM proveedores ORDER BY nombre", f => new Proveedor(f.Largo("id"), f.Texto("nombre"), f.TextoONulo("contacto"))));

    public IReadOnlyList<Vencimiento> Vencimientos(int dias) => bd.Leer(cn => cn.Consultar("""
        SELECT l.id, l.producto_id, p.nombre, p.unidad, l.vence, l.restante_mil
        FROM lotes l JOIN productos p ON p.id = l.producto_id
        WHERE l.restante_mil > 0 AND p.activo = 1 AND l.vence <= $hasta ORDER BY l.vence, p.nombre LIMIT 500
        """, f => new Vencimiento(f.Largo("id"), f.Largo("producto_id"), f.Texto("nombre"), f.Enumerado<Unidad>("unidad"), f.Dia("vence"), f.Largo("restante_mil")),
        ("hasta", DateOnly.FromDateTime(bd.Ahora).AddDays(dias))));

    public IReadOnlyList<MovimientoStock> Movimientos(long? productoId = null, int cuantos = 200) => bd.Leer(cn => cn.Consultar("""
        SELECT m.*, p.nombre AS producto, p.unidad, u.nombre AS usuario
        FROM movimientos_stock m JOIN productos p ON p.id = m.producto_id JOIN usuarios u ON u.id = m.usuario_id
        WHERE $p IS NULL OR m.producto_id = $p ORDER BY m.id DESC LIMIT $n
        """, f => new MovimientoStock(f.Largo("id"), f.Fecha("fecha"), f.Texto("producto"), f.Enumerado<Unidad>("unidad"),
        f.Enumerado<TipoMovimientoStock>("tipo"), f.Largo("cantidad_mil"), f.Largo("saldo_mil"), f.TextoONulo("motivo"), f.Texto("usuario")),
        ("p", productoId), ("n", cuantos)));
}

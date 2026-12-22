using Caja.Datos;
using Caja.Dominio;

namespace Caja.Pruebas;

/// <summary>Negocio ficticio en una carpeta temporal, con reloj que se puede mover.</summary>
public sealed class NegocioDePrueba : IDisposable
{
    public NegocioDePrueba(Capacidades capacidades = Capacidades.Ninguna)
    {
        Carpeta = new CarpetaDatos(Path.Combine(Path.GetTempPath(), "caja-pruebas", Guid.NewGuid().ToString("N")));
        Reloj = new RelojManual(new DateTimeOffset(new DateTime(2026, 12, 21, 10, 0, 0, DateTimeKind.Local)));
        N = Nucleo.Abrir(Carpeta, Reloj, 1000);
        N.Ajustes.GuardarNegocio(null, new Negocio("Negocio de prueba", null, null, Rubro.Otro, capacidades));
        (var dueno, Codigo) = N.Usuarios.CrearPrimerDueno("Dueña", PinDueno);
        Dueno = new Operador(dueno.Id);
        Cajero = new Operador(N.Usuarios.Crear(Dueno, "Cajero", Rol.Cajero, PinCajero).Id);
    }

    public const string PinDueno = "2580";
    public const string PinCajero = "1470";

    public CarpetaDatos Carpeta { get; }
    public RelojManual Reloj { get; }
    public Nucleo N { get; }
    public string Codigo { get; }
    public Operador Dueno { get; }
    public Operador Cajero { get; }

    public Turno AbrirCaja(long fondo = 20_000) => N.Turnos.Abrir(Cajero, 1, fondo);

    public Producto Producto(string nombre = "Arroz", long precio = 1490, long costo = 1000, long stock = 10, Unidad unidad = Unidad.Unidad) =>
        N.Catalogo.PorId(N.Catalogo.Guardar(Dueno, new DatosProducto { Nombre = nombre, Precio = precio, Costo = costo, Unidad = unidad, StockInicialMil = stock * 1000 }))!;

    public static LineaCarrito Linea(Producto p, long mil = 1000) =>
        new() { ProductoId = p.Id, Descripcion = p.Nombre, Unidad = p.Unidad, PrecioBase = p.Precio, CantidadMil = mil };

    public static Carrito Con(params LineaCarrito[] lineas)
    {
        var c = new Carrito();
        c.Lineas.AddRange(lineas);
        return c;
    }

    public VentaDetalle Vender(Turno turno, Carrito carrito, MedioPago medio = MedioPago.Efectivo, long? monto = null, long? cliente = null, Operador? quien = null) =>
        N.Ventas.Cobrar(quien ?? Cajero, new SolicitudCobro(Guid.NewGuid().ToString(), turno.Id, carrito,
            [new PagoIngresado(medio, monto ?? (medio == MedioPago.Efectivo ? Redondeo.Efectivo(carrito.Total) : carrito.Total))], cliente));

    public long Stock(Producto p) => N.Catalogo.PorId(p.Id)!.StockMil;

    public long EfectivoEn(Turno t) => N.Bd.Leer(cn => ServicioTurnos.EfectivoEnCaja(cn, t.Id));

    public long Contar(string tabla) => N.Bd.Leer(cn => cn.Escalar<long>($"SELECT count(*) FROM {tabla}"));

    /// <summary>Lo que siempre debe cumplirse, pase lo que pase.</summary>
    public void ExigirCuadratura() => N.Bd.Leer(cn =>
    {
        Assert.Equal("ok", cn.Escalar<string>("PRAGMA integrity_check"));
        Assert.Empty(cn.Consultar("PRAGMA foreign_key_check", _ => 1));
        Cero("SELECT count(*) FROM productos p WHERE stock_mil <> coalesce((SELECT sum(cantidad_mil) FROM movimientos_stock WHERE producto_id = p.id), 0)");
        Cero("SELECT count(*) FROM ventas v WHERE total + ajuste <> (SELECT sum(monto) FROM pagos WHERE venta_id = v.id)");
        Cero("SELECT count(*) FROM ventas v WHERE total <> (SELECT sum(total) FROM venta_lineas WHERE venta_id = v.id)");
        Cero("SELECT count(*) FROM devoluciones d WHERE total <> (SELECT sum(monto) FROM devolucion_lineas WHERE devolucion_id = d.id)");
        Cero("SELECT count(*) FROM pagos p JOIN ventas v ON v.id = p.venta_id LEFT JOIN (SELECT venta_id, sum(monto) AS monto FROM movimientos_caja WHERE tipo = 'Venta' GROUP BY venta_id) m ON m.venta_id = v.id WHERE p.medio = 'Efectivo' AND p.monto <> coalesce(m.monto, 0)");
        Cero("SELECT (SELECT count(*) FROM ventas) - (SELECT ultimo FROM correlativos WHERE nombre = 'venta')");
        return true;

        void Cero(string sql) => Assert.Equal(0, cn.Escalar<long>(sql));
    });

    public void Dispose()
    {
        N.Dispose();
        try { Directory.Delete(Carpeta.Raiz, true); } catch (IOException) { }
    }
}

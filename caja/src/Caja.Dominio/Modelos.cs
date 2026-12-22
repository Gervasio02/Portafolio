namespace Caja.Dominio;

public sealed record Usuario(long Id, string Nombre, Rol Rol, bool Activo);

/// <summary>Lo que se muestra de un perfil ficticio en la entrada de la demostración.</summary>
public sealed record PerfilDemo(long UsuarioId, string Rol, string Pin);

/// <summary>Quién hace la acción y, si hizo falta, qué dueño la autorizó con su PIN.</summary>
/// <param name="Autorizado">Permisos que el dueño aprobó con su PIN para esta acción, uno por bit. Lo que no vio, no queda aprobado.</param>
public sealed record Operador(long UsuarioId, long? AutorizadoPor = null, int Autorizado = 0)
{
    public Operador Con(long duenoId, Permiso permiso) => this with { AutorizadoPor = duenoId, Autorizado = Autorizado | Bit(permiso) };
    public bool TieneAutorizado(Permiso permiso) => AutorizadoPor is not null && (Autorizado & Bit(permiso)) != 0;
    private static int Bit(Permiso permiso) => 1 << (int)permiso;
}

public sealed record Categoria(long Id, string Nombre, string Color, int Orden);

public sealed record Producto
{
    public long Id { get; init; }
    public string Nombre { get; init; } = "";
    public string? CodigoBarras { get; init; }
    public long? CategoriaId { get; init; }
    public string? Categoria { get; init; }
    public string? ColorCategoria { get; init; }
    public Unidad Unidad { get; init; }
    public long Precio { get; init; }
    public long Costo { get; init; }
    public string? Medida { get; init; }
    public bool ControlaStock { get; init; } = true;
    public long StockMil { get; init; }
    public long MinimoMil { get; init; }
    public bool Favorito { get; init; }
    public bool EsCombo { get; init; }
    public bool TieneFoto { get; init; }
    public bool TieneAgregados { get; init; }
    public bool Activo { get; init; } = true;

    public bool BajoMinimo => ControlaStock && StockMil <= MinimoMil;
}

public sealed record Agregado(long Id, string Nombre, long Precio);

public sealed record ItemCombo(long ProductoId, string Nombre, long CantidadMil);

public enum TipoMovimientoStock { Inicial, Venta, Devolucion, Compra, Ajuste, Merma, Importacion }

public sealed record MovimientoStock(
    long Id, DateTime Fecha, string Producto, Unidad Unidad, TipoMovimientoStock Tipo,
    long CantidadMil, long SaldoMil, string? Motivo, string Usuario);

public sealed record Vencimiento(long LoteId, long ProductoId, string Producto, Unidad Unidad, DateOnly Vence, long RestanteMil);

public sealed record Cliente(long Id, string Nombre, string? Contacto, long? Limite, long Saldo, DateTime? DebeDesde);

public sealed record MovimientoCliente(long Id, DateTime Fecha, string Detalle, long Monto, long? VentaId, long? NumeroVenta);

public sealed record CajaRegistradora(long Id, string Nombre, bool Activa);

public sealed record Turno(
    long Id, long CajaId, string Caja, string Abrio, DateTime AbiertoEn, long Fondo,
    DateTime? CerradoEn, string? Cerro, long? Contado, long? Esperado, string? Nota)
{
    public bool Abierto => CerradoEn is null;
    public long? Diferencia => Contado - Esperado;
}

public enum TipoMovimientoCaja { Fondo, Venta, Ingreso, Retiro, Abono, Devolucion }

public sealed record MovimientoCaja(long Id, DateTime Fecha, TipoMovimientoCaja Tipo, long Monto, string? Motivo, string Usuario);

/// <summary>Totales del turno. <see cref="Esperado"/> viene vacío mientras no se haya contado el efectivo.</summary>
public sealed record ResumenTurno(
    Turno Turno, int Ventas, long TotalVendido, IReadOnlyDictionary<MedioPago, long> PorMedio,
    long Ingresos, long Retiros, long AbonosEfectivo, long DevolucionesEfectivo, long? Esperado);

public sealed record VentaResumen(
    long Id, long Numero, DateTime Fecha, long Total, long Devuelto, bool Anulada,
    string? Cliente, string Medios, string Usuario);

public sealed record LineaVenta(
    long Id, long? ProductoId, string Descripcion, Unidad Unidad, long CantidadMil, long PrecioUnitario,
    long Bruto, long Descuento, long Total, long DevueltaMil, string? Agregados, string? Nota);

public sealed record DevolucionHecha(
    long Id, DateTime Fecha, bool EsAnulacion, string Motivo, long Total,
    IReadOnlyList<(MedioPago Medio, long Monto)> Medios, string Usuario);

public sealed record VentaDetalle(
    long Id, long Numero, DateTime Fecha, long Subtotal, long Descuento, long Total, long Neto, long Iva, long Ajuste,
    string Usuario, string Caja, long? ClienteId, string? Cliente, int? NumeroPedido,
    IReadOnlyList<LineaVenta> Lineas, IReadOnlyList<PagoCalculado> Pagos, IReadOnlyList<DevolucionHecha> Devoluciones)
{
    public long Devuelto => Devoluciones.Sum(d => d.Total);
    public bool Anulada => Devoluciones.Any(d => d.EsAnulacion);
    public bool TodoDevuelto => Lineas.All(l => l.DevueltaMil >= l.CantidadMil);
}

public enum EstadoPedido { EnPreparacion, Listo, Entregado }

public sealed record Pedido(long VentaId, int Numero, string? Nombre, EstadoPedido Estado, DateTime Fecha, IReadOnlyList<string> Lineas);

public sealed record VentaEnEspera(long Id, string Nombre, DateTime Fecha, Carrito Carrito);

public sealed record Cotizacion(long Id, long Numero, DateTime Fecha, DateOnly ValidaHasta, string Cliente, Carrito Carrito, long? NumeroVenta);

public sealed record Proveedor(long Id, string Nombre, string? Contacto);

public sealed record AccionRegistrada(DateTime Fecha, string Usuario, string? AutorizadoPor, string Accion, string Detalle);

public sealed record Negocio(string Nombre, string? Direccion, string? Giro, Rubro Rubro, Capacidades Capacidades)
{
    public bool Tiene(Capacidades c) => Capacidades.HasFlag(c);
}

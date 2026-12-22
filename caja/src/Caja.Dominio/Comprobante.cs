namespace Caja.Dominio;

public enum EstiloLinea { Normal, Negrita, Grande }

/// <summary>Línea ya armada a lo ancho del papel. «Grande» ocupa el doble por letra, como en una impresora térmica.</summary>
public sealed record LineaPapel(string Texto, EstiloLinea Estilo = EstiloLinea.Normal);

public sealed record Documento(string Titulo, int Columnas, IReadOnlyList<LineaPapel> Lineas);

public enum AnchoPapel { Mm58 = 32, Mm80 = 48 }

/// <summary>Arma documentos de texto a columnas fijas para pantalla, impresora de boletas y PDF.</summary>
public sealed class Papel(int columnas)
{
    private readonly List<LineaPapel> _lineas = [];

    public Papel Centrado(string texto, EstiloLinea estilo = EstiloLinea.Normal)
    {
        var ancho = estilo == EstiloLinea.Grande ? columnas / 2 : columnas;
        foreach (var parte in Partir(texto, ancho))
            _lineas.Add(new LineaPapel(new string(' ', (ancho - parte.Length) / 2) + parte, estilo));
        return this;
    }

    public Papel Texto(string texto, EstiloLinea estilo = EstiloLinea.Normal)
    {
        foreach (var parte in Partir(texto, estilo == EstiloLinea.Grande ? columnas / 2 : columnas))
            _lineas.Add(new LineaPapel(parte, estilo));
        return this;
    }

    /// <summary>Texto a la izquierda y valor a la derecha; si no caben juntos, el texto se parte en varias líneas.</summary>
    public Papel Par(string izquierda, string derecha, EstiloLinea estilo = EstiloLinea.Normal)
    {
        var ancho = estilo == EstiloLinea.Grande ? columnas / 2 : columnas;
        var partes = Partir(izquierda, Math.Max(4, ancho - derecha.Length - 1));
        foreach (var parte in partes.SkipLast(1)) _lineas.Add(new LineaPapel(parte, estilo));
        _lineas.Add(new LineaPapel(partes[^1].PadRight(Math.Max(partes[^1].Length + 1, ancho - derecha.Length)) + derecha, estilo));
        return this;
    }

    public Papel Raya()
    {
        _lineas.Add(new LineaPapel(new string('-', columnas)));
        return this;
    }

    public Papel Espacio()
    {
        _lineas.Add(new LineaPapel(""));
        return this;
    }

    public Documento Terminar(string titulo) => new(titulo, columnas, _lineas);

    internal static List<string> Partir(string texto, int ancho)
    {
        var salida = new List<string>();
        var actual = "";
        foreach (var palabraOriginal in texto.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var palabra = palabraOriginal;
            while (true)
            {
                var candidata = actual.Length == 0 ? palabra : $"{actual} {palabra}";
                if (candidata.Length <= ancho) { actual = candidata; break; }
                if (actual.Length > 0) { salida.Add(actual); actual = ""; continue; }
                salida.Add(palabra[..ancho]);
                palabra = palabra[ancho..];
            }
        }
        if (actual.Length > 0 || salida.Count == 0) salida.Add(actual);
        return salida;
    }
}

public sealed record ComprobanteEmitido(string Identificador, Documento Documento, bool TieneValidezTributaria);

/// <summary>
/// Punto de conexión para una boleta electrónica de verdad. Hoy solo existe la simulación; un proveedor
/// autorizado se agrega implementando esta interfaz, sin tocar la venta ni las pantallas.
/// </summary>
public interface IEmisorComprobantes
{
    ComprobanteEmitido Emitir(Negocio negocio, VentaDetalle venta, AnchoPapel ancho);
}

public sealed class EmisorSimulado : IEmisorComprobantes
{
    public const string Leyenda = "Simulación · sin validez tributaria";

    public ComprobanteEmitido Emitir(Negocio negocio, VentaDetalle venta, AnchoPapel ancho)
    {
        var papel = new Papel((int)ancho)
            .Centrado(negocio.Nombre, EstiloLinea.Grande);
        if (!string.IsNullOrWhiteSpace(negocio.Giro)) papel.Centrado(negocio.Giro);
        if (!string.IsNullOrWhiteSpace(negocio.Direccion)) papel.Centrado(negocio.Direccion);
        papel.Raya()
            .Centrado("Boleta de muestra", EstiloLinea.Negrita)
            .Centrado($"N° interno {venta.Numero:000000}", EstiloLinea.Negrita)
            .Centrado(Leyenda, EstiloLinea.Negrita)
            .Raya();
        if (venta.Anulada) papel.Centrado("VENTA ANULADA", EstiloLinea.Grande).Raya();
        if (venta.NumeroPedido is { } pedido) papel.Centrado($"Pedido {pedido}", EstiloLinea.Grande).Raya();

        papel.Par($"{venta.Fecha:dd-MM-yyyy HH:mm}", venta.Caja).Texto($"Atendió: {venta.Usuario}");
        if (venta.Cliente is not null) papel.Texto($"Cliente: {venta.Cliente}");
        papel.Raya();

        foreach (var linea in venta.Lineas)
        {
            papel.Texto(linea.Descripcion);
            if (!string.IsNullOrEmpty(linea.Agregados)) papel.Texto($"  + {linea.Agregados}");
            if (!string.IsNullOrEmpty(linea.Nota)) papel.Texto($"  ({linea.Nota})");
            papel.Par($"  {Cantidades.Formato(linea.CantidadMil, linea.Unidad)} x {Dinero.Formato(linea.PrecioUnitario)}",
                Dinero.Formato(linea.Bruto));
        }
        papel.Raya();
        if (venta.Descuento > 0)
            papel.Par("Subtotal", Dinero.Formato(venta.Subtotal)).Par("Descuento", Dinero.Formato(-venta.Descuento));
        papel.Par("Neto", Dinero.Formato(venta.Neto))
            .Par($"IVA {Iva.Porcentaje}% incluido", Dinero.Formato(venta.Iva))
            .Par("TOTAL", Dinero.Formato(venta.Total), EstiloLinea.Grande)
            .Raya();

        foreach (var pago in venta.Pagos)
        {
            if (pago.Medio == MedioPago.Efectivo)
            {
                if (venta.Ajuste != 0) papel.Par("Redondeo efectivo", Dinero.Formato(venta.Ajuste));
                papel.Par("Efectivo a pagar", Dinero.Formato(pago.Monto))
                    .Par("Recibido", Dinero.Formato(pago.Recibido))
                    .Par("Vuelto", Dinero.Formato(pago.Vuelto), EstiloLinea.Negrita);
            }
            else
            {
                papel.Par(pago.Medio == MedioPago.Fiado ? "Queda anotado (fiado)" : Medios.Nombre(pago.Medio), Dinero.Formato(pago.Monto));
            }
        }

        foreach (var devolucion in venta.Devoluciones)
            papel.Raya()
                .Par($"{(devolucion.EsAnulacion ? "Anulada" : "Devolución")} {devolucion.Fecha:dd-MM-yyyy HH:mm}", Dinero.Formato(-devolucion.Total))
                .Texto($"Motivo: {devolucion.Motivo}");

        papel.Raya().Centrado("Gracias por su compra").Centrado(Leyenda, EstiloLinea.Negrita);
        return new ComprobanteEmitido($"SIM-{venta.Numero:000000}", papel.Terminar($"Boleta de muestra {venta.Numero:000000}"), false);
    }
}

/// <summary>Otros papeles del negocio: cierre de caja y cotización.</summary>
public static class Papeles
{
    public static Documento Cierre(Negocio negocio, ResumenTurno resumen, AnchoPapel ancho)
    {
        var t = resumen.Turno;
        var papel = new Papel((int)ancho)
            .Centrado(negocio.Nombre, EstiloLinea.Grande)
            .Centrado("Cierre de caja", EstiloLinea.Negrita)
            .Raya()
            .Par("Caja", t.Caja)
            .Par("Abrió", $"{t.Abrio} {t.AbiertoEn:dd-MM HH:mm}")
            .Par("Cerró", $"{t.Cerro} {t.CerradoEn:dd-MM HH:mm}")
            .Raya()
            .Par("Ventas", resumen.Ventas.ToString("#,0", Dinero.Chile))
            .Par("Total vendido", Dinero.Formato(resumen.TotalVendido), EstiloLinea.Negrita);
        foreach (var (medio, monto) in resumen.PorMedio.OrderBy(p => p.Key))
            papel.Par($"  {Medios.Nombre(medio)}", Dinero.Formato(monto));
        papel.Raya()
            .Par("Fondo inicial", Dinero.Formato(t.Fondo))
            .Par("Ventas en efectivo", Dinero.Formato(resumen.PorMedio.GetValueOrDefault(MedioPago.Efectivo)))
            .Par("Abonos de fiado", Dinero.Formato(resumen.AbonosEfectivo))
            .Par("Ingresos", Dinero.Formato(resumen.Ingresos))
            .Par("Retiros", Dinero.Formato(-resumen.Retiros))
            .Par("Devoluciones", Dinero.Formato(-resumen.DevolucionesEfectivo))
            .Raya()
            .Par("Debía haber", Dinero.Formato(t.Esperado ?? 0))
            .Par("Se contó", Dinero.Formato(t.Contado ?? 0))
            .Par(t.Diferencia switch { > 0 => "Sobra", < 0 => "Falta", _ => "Cuadra" },
                Dinero.Formato(Math.Abs(t.Diferencia ?? 0)), EstiloLinea.Grande);
        if (!string.IsNullOrWhiteSpace(t.Nota)) papel.Raya().Texto($"Nota: {t.Nota}");
        papel.Espacio().Espacio().Centrado("_______________________").Centrado("Firma");
        return papel.Terminar($"Cierre de caja {t.CerradoEn:yyyy-MM-dd HHmm}");
    }

    public static Documento DeCotizacion(Negocio negocio, Cotizacion cotizacion, AnchoPapel ancho)
    {
        var papel = new Papel((int)ancho)
            .Centrado(negocio.Nombre, EstiloLinea.Grande)
            .Centrado($"Cotización N° {cotizacion.Numero}", EstiloLinea.Negrita)
            .Raya()
            .Par("Fecha", $"{cotizacion.Fecha:dd-MM-yyyy}")
            .Par("Vale hasta", $"{cotizacion.ValidaHasta:dd-MM-yyyy}");
        if (cotizacion.Cliente.Length > 0) papel.Texto($"Para: {cotizacion.Cliente}");
        papel.Raya();
        foreach (var linea in cotizacion.Carrito.Lineas)
            papel.Texto(linea.Descripcion)
                .Par($"  {Cantidades.Formato(linea.CantidadMil, linea.Unidad)} x {Dinero.Formato(linea.PrecioUnitario)}", Dinero.Formato(linea.Bruto));
        papel.Raya();
        if (cotizacion.Carrito.DescuentoTotal > 0) papel.Par("Descuento", Dinero.Formato(-cotizacion.Carrito.DescuentoTotal));
        papel.Par("TOTAL", Dinero.Formato(cotizacion.Carrito.Total), EstiloLinea.Grande)
            .Centrado("Precios con IVA incluido")
            .Centrado("Esto no es una boleta");
        return papel.Terminar($"Cotización {cotizacion.Numero}");
    }
}

using System.Globalization;
using System.Text;
using BodegaNet.Dominio;

namespace BodegaNet.Servicios;

/// <summary>Formatos chilenos sin depender de ICU: punto de miles y coma decimal.</summary>
public static class Formato
{
    private static readonly NumberFormatInfo Chile = new()
    {
        NumberGroupSeparator = ".",
        NumberDecimalSeparator = ",",
        NegativeSign = "-",
    };

    private static readonly TimeZoneInfo ZonaChile = BuscarZona();

    public static string Pesos(decimal valor) =>
        (valor < 0 ? "-$" : "$") + Math.Abs(Math.Round(valor, 0, MidpointRounding.AwayFromZero)).ToString("N0", Chile);

    /// <summary>Costo con hasta dos decimales, útil para promedios.</summary>
    public static string Costo(decimal valor) => "$" + Math.Round(valor, 2, MidpointRounding.AwayFromZero).ToString("#,##0.##", Chile);

    public static string Numero(long valor) => valor.ToString("N0", Chile);

    public static string Decimal(decimal valor, int decimales) =>
        Math.Round(valor, decimales, MidpointRounding.AwayFromZero)
            .ToString(decimales > 0 ? "0." + new string('#', decimales) : "0", Chile);

    /// <summary>Entero sin separadores, para atributos HTML como value o max.</summary>
    public static string Entero(decimal valor) =>
        Math.Round(valor, 0, MidpointRounding.AwayFromZero).ToString("0", CultureInfo.InvariantCulture);

    public static DateTime HoraChile(DateTime utc) =>
        TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), ZonaChile);

    /// <summary>Primer instante de un día chileno, en UTC.</summary>
    public static DateTime InicioDelDiaUtc(DateOnly dia)
    {
        var local = dia.ToDateTime(TimeOnly.MinValue);
        // En el cambio al horario de verano la medianoche no existe: el día parte a la 1:00.
        if (ZonaChile.IsInvalidTime(local))
        {
            local = local.AddHours(1);
        }

        return local.Year < 2 ? DateTime.SpecifyKind(local, DateTimeKind.Utc) : TimeZoneInfo.ConvertTimeToUtc(local, ZonaChile);
    }

    public static string Fecha(DateTime utc) => HoraChile(utc).ToString("dd-MM-yyyy HH:mm", CultureInfo.InvariantCulture);

    public static string Tipo(TipoMovimiento tipo) => tipo switch
    {
        TipoMovimiento.Entrada => "Entrada",
        TipoMovimiento.Salida => "Salida",
        TipoMovimiento.Ajuste => "Ajuste",
        TipoMovimiento.TransferenciaSalida => "Traslado: sale",
        TipoMovimiento.TransferenciaEntrada => "Traslado: entra",
        _ => tipo.ToString(),
    };

    private static TimeZoneInfo BuscarZona()
    {
        // Windows usa otro nombre y, sin ICU, no traduce el identificador IANA.
        foreach (var id in new[] { "America/Santiago", "Pacific SA Standard Time" })
        {
            if (TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zona))
            {
                return zona;
            }
        }

        return TimeZoneInfo.Utc;
    }
}

/// <summary>
/// Lee montos como se escriben en Chile: «1.250» son mil doscientos cincuenta y
/// «1.250,50» lleva decimales. También acepta «1250.5» como lo entrega un teclado numérico.
/// </summary>
public static class MontoChileno
{
    public static bool Leer(string? texto, out decimal valor)
    {
        valor = 0;
        var t = (texto ?? "").Replace("$", "").Replace(" ", "").Replace("\u00a0", "");
        if (t.Length is 0 or > 24 || !t.All(c => char.IsAsciiDigit(c) || c is '.' or ','))
        {
            return false;
        }

        var partes = t.Split(',');
        if (partes.Length > 2)
        {
            return false;
        }

        var grupos = partes[0].Split('.');
        var conMiles = grupos.Length > 1 && grupos[0].Length is >= 1 and <= 3 && grupos[0] != "0" && grupos.Skip(1).All(g => g.Length == 3);
        string normal;
        if (grupos.Length == 1 || conMiles)
        {
            normal = string.Concat(grupos) + (partes.Length == 2 ? "." + partes[1] : "");
        }
        else if (grupos.Length == 2 && partes.Length == 1)
        {
            normal = t;
        }
        else
        {
            return false;
        }

        return decimal.TryParse(normal, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out valor);
    }
}

public static class Texto
{
    /// <summary>Busca sin distinguir mayúsculas ni tildes: «carton» encuentra «cartón».</summary>
    public static bool Contiene(string texto, string buscado) =>
        SinTildes(texto).Contains(SinTildes(buscado), StringComparison.OrdinalIgnoreCase);

    // La app corre sin ICU (InvariantGlobalization), así que las tildes se quitan con una tabla propia.
    private static string SinTildes(string texto) => string.Create(texto.Length, texto, (destino, origen) =>
    {
        const string con = "áéíóúüñÁÉÍÓÚÜÑ";
        const string sin = "aeiouunAEIOUUN";
        for (var i = 0; i < origen.Length; i++)
        {
            var lugar = con.IndexOf(origen[i]);
            destino[i] = lugar < 0 ? origen[i] : sin[lugar];
        }
    });
}

public static class ExportadorCsv
{
    /// <summary>
    /// Kardex en CSV separado por punto y coma (lo que espera Excel en Chile),
    /// con BOM UTF-8 para que respete los acentos.
    /// </summary>
    public static byte[] Kardex(Producto producto, Bodega bodega, IEnumerable<FilaMovimiento> filas)
    {
        var sb = new StringBuilder();
        sb.Append("Kardex;").Append(Celda($"{producto.Sku} {producto.Nombre}")).Append(';').Append(Celda(bodega.Nombre)).Append("\r\n");
        sb.Append("Fecha;Tipo;Referencia;Entrada;Salida;Costo unitario;Saldo;Costo promedio;Saldo valorizado;Usuario\r\n");
        foreach (var f in filas)
        {
            sb.Append(Formato.Fecha(f.Fecha)).Append(';')
                .Append(Celda(Formato.Tipo(f.Tipo))).Append(';')
                .Append(Celda(f.Referencia ?? "")).Append(';')
                .Append(f.Entrada.ToString(CultureInfo.InvariantCulture)).Append(';')
                .Append(f.Salida.ToString(CultureInfo.InvariantCulture)).Append(';')
                .Append(Formato.Decimal(f.CostoUnitario, 4)).Append(';')
                .Append(f.SaldoCantidad.ToString(CultureInfo.InvariantCulture)).Append(';')
                .Append(Formato.Decimal(f.SaldoCostoPromedio, 4)).Append(';')
                .Append(Formato.Decimal(f.SaldoValor, 2)).Append(';')
                .Append(Celda(f.Usuario)).Append("\r\n");
        }

        return ConBom(sb);
    }

    /// <summary>Tabla genérica: todas las celdas pasan por <see cref="Celda"/>.</summary>
    public static byte[] Tabla(string[] encabezado, IEnumerable<string[]> filas)
    {
        var sb = new StringBuilder();
        sb.AppendJoin(';', encabezado.Select(Celda)).Append("\r\n");
        foreach (var fila in filas)
        {
            sb.AppendJoin(';', fila.Select(Celda)).Append("\r\n");
        }

        return ConBom(sb);
    }

    public static byte[] Movimientos(IEnumerable<FilaMovimiento> filas) => Tabla(
        ["Fecha", "Tipo", "SKU", "Producto", "Bodega", "Entrada", "Salida", "Costo unitario", "Saldo", "Referencia", "Usuario"],
        filas.Select(f => new[]
        {
            Formato.Fecha(f.Fecha), Formato.Tipo(f.Tipo), f.Sku, f.Producto, f.Bodega, Entero(f.Entrada), Entero(f.Salida),
            Formato.Decimal(f.CostoUnitario, 4), Entero(f.SaldoCantidad), f.Referencia ?? "", f.Usuario,
        }));

    public static byte[] Productos(IEnumerable<FilaProducto> filas) => Tabla(
        ["SKU", "Producto", "Unidad", "Stock total", "Stock mínimo", "Valor", "Estado"],
        filas.Select(p => new[]
        {
            p.Sku, p.Nombre, p.Unidad, Entero(p.StockTotal), Entero(p.StockMinimo), Formato.Decimal(p.Valor, 2),
            !p.Activo ? "Inactivo" : p.BajoMinimo ? "Por reponer" : "Suficiente",
        }));

    public static byte[] Existencias(IEnumerable<FilaExistencia> filas) => Tabla(
        ["Bodega", "SKU", "Producto", "Unidad", "Cantidad", "Costo promedio", "Valor"],
        filas.Select(e => new[]
        {
            e.Bodega, e.Sku, e.Producto, e.Unidad, Entero(e.Cantidad), Formato.Decimal(e.CostoPromedio, 4), Formato.Decimal(e.Valor, 2),
        }));

    public static byte[] Actividades(IEnumerable<Actividad> filas) => Tabla(
        ["Fecha", "Usuario", "Categoría", "Detalle"],
        filas.Select(a => new[] { Formato.Fecha(a.Fecha), a.Usuario, a.Categoria.ToString(), a.Detalle }));

    private static string Entero(long valor) => valor.ToString(CultureInfo.InvariantCulture);

    private static byte[] ConBom(StringBuilder sb) => [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(sb.ToString())];

    /// <summary>
    /// Escapa comillas y separadores, y neutraliza fórmulas (=, +, -, @) para
    /// que una referencia escrita por un usuario no se ejecute en Excel.
    /// </summary>
    public static string Celda(string valor)
    {
        if (valor.Length > 0 && "=+-@\t\r".Contains(valor[0]))
        {
            valor = "'" + valor;
        }

        return valor.IndexOfAny([';', '"', '\n', '\r']) >= 0
            ? "\"" + valor.Replace("\"", "\"\"") + "\""
            : valor;
    }
}

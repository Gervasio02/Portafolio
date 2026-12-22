namespace Caja.Dominio;

public enum Unidad { Unidad, Kilo, Metro, Litro }

/// <summary>
/// Las cantidades se guardan en milésimas enteras: 1 unidad = 1000, 1 kilo = 1000 gramos,
/// 1 metro = 1000 milímetros, 1 litro = 1000 mililitros.
/// </summary>
public static class Cantidades
{
    public const long Una = 1000;
    public const long Maxima = 1_000_000 * Una;

    /// <summary>Precio por cantidad, redondeado al peso más cercano.</summary>
    public static long Importe(long precio, long mil)
    {
        var producto = (Int128)precio * mil;
        var signo = producto < 0 ? -1 : 1;
        return checked((long)(signo * ((producto * signo + 500) / 1000)));
    }

    /// <summary>Cuánto se puede llevar con cierta cantidad de dinero («deme $2.000 de pan»).</summary>
    public static long PorDinero(long pesos, long precio) =>
        precio <= 0 ? 0 : (long)(((Int128)pesos * Una + precio / 2) / precio);

    public static string Formato(long mil)
    {
        var signo = mil < 0 ? "-" : "";
        var valor = Math.Abs(mil);
        var entero = (valor / Una).ToString("#,0", Dinero.Chile);
        var resto = valor % Una;
        return resto == 0 ? signo + entero : $"{signo}{entero},{resto.ToString("000").TrimEnd('0')}";
    }

    public static string Formato(long mil, Unidad unidad) => unidad switch
    {
        // En kilos siempre se muestran los gramos: «0,350 kg» se lee mejor en una pesa.
        Unidad.Kilo => $"{(mil < 0 ? "-" : "")}{(Math.Abs(mil) / Una).ToString("#,0", Dinero.Chile)},{Math.Abs(mil) % Una:000} kg",
        _ => $"{Formato(mil)} {Abreviatura(unidad)}",
    };

    public static string Abreviatura(Unidad unidad) => unidad switch
    {
        Unidad.Kilo => "kg",
        Unidad.Metro => "m",
        Unidad.Litro => "L",
        _ => "un",
    };

    public static string Nombre(Unidad unidad) => unidad switch
    {
        Unidad.Kilo => "Por kilo",
        Unidad.Metro => "Por metro",
        Unidad.Litro => "Por litro",
        _ => "Por unidad",
    };

    /// <summary>En las cantidades, tanto el punto como la coma separan decimales (así llega del teclado numérico).</summary>
    public static bool Leer(string? texto, Unidad unidad, out long mil)
    {
        mil = 0;
        var limpio = (texto ?? "").Trim().Replace(',', '.');
        var partes = limpio.Split('.');
        if (partes.Length > 2 || limpio.Length == 0) return false;
        var decimales = partes.Length == 2 ? partes[1] : "";
        if (decimales.Length > 3 || partes[0].Length > 7) return false;
        if (partes[0].Length + decimales.Length == 0) return false;
        if (!partes[0].All(char.IsAsciiDigit) || !decimales.All(char.IsAsciiDigit)) return false;

        mil = (partes[0].Length == 0 ? 0 : long.Parse(partes[0])) * Una
            + (decimales.Length == 0 ? 0 : long.Parse(decimales.PadRight(3, '0')));
        if (unidad == Unidad.Unidad && mil % Una != 0) return false;
        return mil <= Maxima;
    }
}

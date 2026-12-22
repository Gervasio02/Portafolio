using System.Globalization;

namespace Caja.Dominio;

/// <summary>El dinero se guarda siempre como pesos enteros (long). Aquí solo se lee y se muestra.</summary>
public static class Dinero
{
    /// <summary>Tope por precio o pago: deja holgura de sobra para que ninguna suma desborde.</summary>
    public const long Maximo = 1_000_000_000;

    // Formato propio: no depende del idioma ni de la región configurada en Windows.
    internal static readonly NumberFormatInfo Chile = new()
    {
        NumberGroupSeparator = ".",
        NumberDecimalSeparator = ",",
        NumberGroupSizes = [3],
    };

    public static string Formato(long pesos) =>
        (pesos < 0 ? "-$" : "$") + Math.Abs(pesos).ToString("#,0", Chile);

    /// <summary>Lee «12.990», «$ 12990» o «12990». Los decimales no existen en pesos: se rechazan.</summary>
    public static bool Leer(string? texto, out long pesos)
    {
        pesos = 0;
        var limpio = (texto ?? "").Replace("$", "").Replace(" ", "").Replace("\u00a0", "");
        if (limpio.Length == 0) return false;
        if (limpio.Contains('.'))
        {
            var grupos = limpio.Split('.');
            if (grupos[0].Length is 0 or > 3 || grupos.Skip(1).Any(g => g.Length != 3)) return false;
            limpio = string.Concat(grupos);
        }
        return limpio.All(char.IsAsciiDigit)
            && long.TryParse(limpio, NumberStyles.None, CultureInfo.InvariantCulture, out pesos)
            && pesos <= Maximo;
    }
}

/// <summary>Redondeo del pago en efectivo (Ley 20.956): 1 a 5 baja a la decena, 6 a 9 sube.</summary>
public static class Redondeo
{
    public static long Efectivo(long pesos)
    {
        if (pesos < 0) return -Efectivo(-pesos);
        var resto = pesos % 10;
        return resto <= 5 ? pesos - resto : pesos + (10 - resto);
    }
}

/// <summary>Los precios se muestran con IVA incluido; el neto se obtiene desde el total.</summary>
public static class Iva
{
    public const int Porcentaje = 19;

    public static (long Neto, long Impuesto) Desglosar(long total)
    {
        // Redondeo al peso más cercano, solo con enteros.
        var neto = (total * 200 + (100 + Porcentaje)) / (2 * (100 + Porcentaje));
        return (neto, total - neto);
    }
}

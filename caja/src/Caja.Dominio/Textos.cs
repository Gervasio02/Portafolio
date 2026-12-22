using System.Globalization;
using System.Text;

namespace Caja.Dominio;

public static class Textos
{
    /// <summary>Minúsculas y sin tildes, para que «azucar» encuentre «Azúcar».</summary>
    public static string Normalizar(string? texto)
    {
        var salida = new StringBuilder();
        foreach (var c in (texto ?? "").Trim().ToLowerInvariant().Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            // «1/2"» y «1/2» deben encontrarse igual en una ferretería.
            if (c is '"' or '\'' or '”' or '“') continue;
            if (char.IsWhiteSpace(c))
            {
                if (salida.Length > 0 && salida[^1] != ' ') salida.Append(' ');
                continue;
            }
            salida.Append(c);
        }
        return salida.ToString().TrimEnd();
    }

    /// <summary>Quita saltos y caracteres de control, recorta y limita el largo.</summary>
    public static string Limpiar(string? texto, int maximo)
    {
        var limpio = new string([.. (texto ?? "").Select(c => char.IsControl(c) ? ' ' : c)]).Trim();
        return limpio.Length <= maximo ? limpio : limpio[..maximo].TrimEnd();
    }

    public static string Exigir(string? texto, int maximo, string siFalta)
    {
        var limpio = Limpiar(texto, maximo);
        return limpio.Length == 0 ? throw new ReglaException(siFalta) : limpio;
    }
}

using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace Modernizador.Web.Datos;

/// <summary>
/// Lo justo para mostrar los informes de docs/modernizador: párrafos, tablas, listas, negritas, código y enlaces.
/// Todo el texto se escapa; no admite HTML.
/// </summary>
internal static partial class Markdown
{
    private const string Repositorio = "https://github.com/Gervasio02/Portafolio/blob/main/";

    public static string Bloques(string texto)
    {
        var salida = new StringBuilder();
        foreach (var bloque in texto.ReplaceLineEndings("\n").Split("\n\n", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var lineas = bloque.Split('\n');
            if (lineas[0].StartsWith('|'))
                Tabla(salida, lineas);
            else if (lineas[0].StartsWith("- "))
                salida.Append("<ul>").AppendJoin("", Puntos(lineas).Select(punto => "<li>" + EnLinea(punto) + "</li>")).Append("</ul>");
            else
                salida.Append("<p>").Append(EnLinea(string.Join(' ', lineas))).Append("</p>");
        }
        return salida.ToString();
    }

    public static string EnLinea(string texto)
    {
        var html = WebUtility.HtmlEncode(texto).Replace("&#39;", "'");
        html = Enlace().Replace(html, par => Destino(par.Groups[2].Value) is { } destino ? $"<a href=\"{destino}\">{par.Groups[1].Value}</a>" : par.Groups[1].Value);
        html = Codigo().Replace(html, "<code>$1</code>");
        return Negrita().Replace(html, "<strong>$1</strong>");
    }

    /// <summary>Las celdas de cada fila, sin el encabezado ni la línea de guiones.</summary>
    public static IEnumerable<string[]> Filas(string texto) =>
        texto.ReplaceLineEndings("\n").Split('\n').Where(linea => linea.StartsWith('|')).Skip(2).Select(Celdas);

    private static void Tabla(StringBuilder salida, string[] lineas)
    {
        salida.Append("<div class=\"desliza\" tabindex=\"0\" role=\"group\" aria-label=\"Tabla del caso\"><table><thead><tr>")
            .AppendJoin("", Celdas(lineas[0]).Select(celda => "<th scope=\"col\">" + EnLinea(celda) + "</th>")).Append("</tr></thead><tbody>");
        foreach (var linea in lineas.Skip(2))
            salida.Append("<tr>").AppendJoin("", Celdas(linea).Select(celda => "<td>" + EnLinea(celda) + "</td>")).Append("</tr>");
        salida.Append("</tbody></table></div>");
    }

    private static string[] Celdas(string linea) => [.. linea.Trim().Trim('|').Split(" | ").Select(celda => celda.Trim())];

    // Una línea que no parte con guion continúa el punto anterior.
    private static List<string> Puntos(string[] lineas)
    {
        var puntos = new List<string>();
        foreach (var linea in lineas)
            if (linea.StartsWith("- "))
                puntos.Add(linea[2..]);
            else
                puntos[^1] += " " + linea.Trim();
        return puntos;
    }

    // Los enlaces del repositorio son relativos a docs/modernizador; los que apuntan a una regla quedan en la página.
    private static string? Destino(string destino) => destino switch
    {
        _ when destino.StartsWith("https://") => destino,
        _ when ReglaEnlazada().Match(destino) is { Success: true } regla => "/diagnostico#" + regla.Groups[1].Value,
        _ when destino.StartsWith("../../") => Repositorio + destino[6..],
        _ when destino.EndsWith(".md") || destino.Contains(".md#") => Repositorio + "docs/modernizador/" + destino,
        _ => null,
    };

    [GeneratedRegex(@"\[([^\]]+)\]\(([^)\s]+)\)")]
    private static partial Regex Enlace();

    [GeneratedRegex("`([^`]+)`")]
    private static partial Regex Codigo();

    [GeneratedRegex(@"\*\*([^*]+)\*\*")]
    private static partial Regex Negrita();

    [GeneratedRegex(@"^evidencia\.md#(r\d\d)-")]
    private static partial Regex ReglaEnlazada();
}

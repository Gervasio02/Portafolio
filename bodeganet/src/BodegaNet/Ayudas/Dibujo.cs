using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Html;

namespace BodegaNet.Ayudas;

/// <summary>Dibujos del rack hechos en el servidor. Son un apoyo visual: la cifra siempre va escrita al lado.</summary>
public static class Dibujo
{
    /// <summary>Cajas dibujadas que equivalen al stock mínimo de un producto.</summary>
    public const int CajasDelMinimo = 10;

    private const int Ancho = 16;
    private const int Alto = 14;

    /// <summary>Cuántas cajas dibujar para una cantidad: con stock siempre se ve al menos una.</summary>
    public static int CajasPara(long cantidad, long minimo, int tope) => cantidad <= 0
        ? 0
        : minimo <= 0
            ? Math.Min(tope, CajasDelMinimo)
            : (int)Math.Clamp(Math.Round((decimal)cantidad * CajasDelMinimo / minimo, MidpointRounding.AwayFromZero), 1, tope);

    /// <summary>Cajas presentes en el total. Si falta aunque sea una unidad, queda al menos un lugar vacío.</summary>
    public static int CajasDelTotal(long total, long minimo) => total >= minimo
        ? CajasDelMinimo
        : Math.Min(CajasDelMinimo - 1, CajasPara(total, minimo, CajasDelMinimo));

    /// <summary>Cajas apiladas desde abajo; las que faltan van punteadas.</summary>
    public static IHtmlContent Cajas(int llenas, int faltan = 0, int porFila = 10, int filas = 1)
    {
        var sb = new StringBuilder();
        sb.Append(CultureInfo.InvariantCulture, $"<svg class=\"cajas\" viewBox=\"0 0 {porFila * Ancho} {filas * Alto}\" aria-hidden=\"true\">");
        Trazar(sb, "caja", 0, llenas, porFila, filas);
        Trazar(sb, "caja-falta", llenas, faltan, porFila, filas);
        return new HtmlString(sb.Append("</svg>").ToString());
    }

    private static void Trazar(StringBuilder sb, string clase, int desde, int cuantas, int porFila, int filas)
    {
        var hasta = Math.Min(desde + cuantas, porFila * filas);
        if (hasta <= desde)
        {
            return;
        }

        sb.Append("<path class=\"").Append(clase).Append("\" d=\"");
        for (var i = desde; i < hasta; i++)
        {
            sb.Append(CultureInfo.InvariantCulture, $"M{(i % porFila * Ancho) + 1} {((filas - 1 - (i / porFila)) * Alto) + 1}h14v13h-14z");
        }

        sb.Append("\"/>");
        if (clase != "caja")
        {
            return;
        }

        sb.Append("<path class=\"cinta\" d=\"");
        for (var i = desde; i < hasta; i++)
        {
            sb.Append(CultureInfo.InvariantCulture, $"M{(i % porFila * Ancho) + 8} {((filas - 1 - (i / porFila)) * Alto) + 1}v5");
        }

        sb.Append("\"/>");
    }

    /// <summary>
    /// Código de barras Code 39 del SKU, el mismo que lee una pistola de bodega.
    /// Si el texto es demasiado largo para la etiqueta, no se dibuja.
    /// </summary>
    public static IHtmlContent Barras(string sku)
    {
        if (sku.Length > 14 || Code39.Codificar(sku) is not { } modulos)
        {
            return HtmlString.Empty;
        }

        var sb = new StringBuilder();
        var x = 0;
        foreach (var (ancho, barra) in modulos)
        {
            if (barra)
            {
                sb.Append(CultureInfo.InvariantCulture, $"M{x} 0h{ancho}v20h-{ancho}z");
            }

            x += ancho;
        }

        return new HtmlString(string.Create(CultureInfo.InvariantCulture,
            $"<svg class=\"barras\" viewBox=\"0 0 {x} 20\" width=\"{x}\" height=\"20\" preserveAspectRatio=\"none\" shape-rendering=\"crispEdges\" aria-hidden=\"true\"><path d=\"{sb}\"/></svg>"));
    }
}

/// <summary>Code 39: nueve elementos por carácter, tres de ellos anchos, y un asterisco a cada lado.</summary>
public static class Code39
{
    private const string Caracteres = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-*";

    private static readonly string[] Patrones =
    [
        "nnnwwnwnn", "wnnwnnnnw", "nnwwnnnnw", "wnwwnnnnn", "nnnwwnnnw", "wnnwwnnnn", "nnwwwnnnn", "nnnwnnwnw", "wnnwnnwnn", "nnwwnnwnn",
        "wnnnnwnnw", "nnwnnwnnw", "wnwnnwnnn", "nnnnwwnnw", "wnnnwwnnn", "nnwnwwnnn", "nnnnnwwnw", "wnnnnwwnn", "nnwnnwwnn", "nnnnwwwnn",
        "wnnnnnnww", "nnwnnnnww", "wnwnnnnwn", "nnnnwnnww", "wnnnwnnwn", "nnwnwnnwn", "nnnnnnwww", "wnnnnnwwn", "nnwnnnwwn", "nnnnwnwwn",
        "wwnnnnnnw", "nwwnnnnnw", "wwwnnnnnn", "nwnnwnnnw", "wwnnwnnnn", "nwwnwnnnn", "nwnnnnwnw", "nwnnwnwnn",
    ];

    /// <summary>Barras y espacios en orden, o <c>null</c> si hay un carácter que Code 39 básico no admite.</summary>
    public static List<(int Ancho, bool Barra)>? Codificar(string texto)
    {
        var modulos = new List<(int, bool)>();
        foreach (var c in $"*{texto}*")
        {
            var i = Caracteres.IndexOf(c);
            if (i < 0 || (c == '*' && texto.Contains('*')))
            {
                return null;
            }

            if (modulos.Count > 0)
            {
                modulos.Add((1, false));
            }

            modulos.AddRange(Patrones[i].Select((e, n) => (e == 'w' ? 2 : 1, n % 2 == 0)));
        }

        return modulos;
    }
}

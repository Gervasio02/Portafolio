namespace BodegaNet.Pages.Shared;

/// <summary>Datos para el parcial <c>_Paginas</c>. Conserva los filtros en cada enlace.</summary>
public sealed record Paginacion(string Pagina, int Actual, int Total, int PorPagina, IDictionary<string, string?> Filtros)
{
    public int Paginas => Math.Max(1, (int)Math.Ceiling(Total / (double)PorPagina));

    public int Desde => Total == 0 ? 0 : ((Actual - 1) * PorPagina) + 1;

    public int Hasta => Math.Min(Total, Actual * PorPagina);

    /// <summary>Lleva un número de página cualquiera al rango que existe.</summary>
    public static int Ajustar(int pagina, int total, int porPagina) =>
        Math.Clamp(pagina, 1, Math.Max(1, (int)Math.Ceiling(total / (double)porPagina)));

    public Dictionary<string, string> Ruta(int numero)
    {
        var ruta = Filtros.Where(f => !string.IsNullOrEmpty(f.Value)).ToDictionary(f => f.Key, f => f.Value!);
        ruta["pagina"] = numero.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return ruta;
    }
}

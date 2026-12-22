using BodegaNet.Servicios;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace BodegaNet.Pages.Productos;

public sealed class IndexModel(ConsultasInventario consultas) : PageModel
{
    [BindProperty(SupportsGet = true)]
    public string? Buscar { get; set; }

    [BindProperty(SupportsGet = true)]
    public string? Estado { get; set; }

    public bool HayFiltro => !string.IsNullOrWhiteSpace(Buscar) || !string.IsNullOrEmpty(Estado);

    public List<FilaProducto> Filas { get; private set; } = [];

    public Task OnGetAsync(CancellationToken ct) => CargarAsync(ct);

    public async Task<IActionResult> OnGetCsvAsync(CancellationToken ct)
    {
        await CargarAsync(ct);
        return File(ExportadorCsv.Productos(Filas), "text/csv; charset=utf-8", "productos.csv");
    }

    private async Task CargarAsync(CancellationToken ct)
    {
        var texto = Buscar?.Trim() ?? "";
        Filas = (await consultas.ProductosAsync(ct))
            .Where(p => texto.Length == 0 || Texto.Contiene(p.Sku, texto) || Texto.Contiene(p.Nombre, texto))
            .Where(p => Estado switch
            {
                "reponer" => p.BajoMinimo,
                "suficiente" => p.Activo && !p.BajoMinimo,
                "inactivo" => !p.Activo,
                _ => true,
            })
            .ToList();
    }
}

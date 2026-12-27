using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace BodegaNet.Pages;

public sealed class IndexModel(ConsultasInventario consultas) : PageModel
{
    private const int FilasDelPlano = 12;

    /// <summary>«tabla» muestra todos los productos en filas; cualquier otro valor, el rack.</summary>
    [BindProperty(SupportsGet = true)]
    public string? Vista { get; set; }

    public bool EnTabla => Vista == "tabla";

    public Resumen Resumen { get; private set; } = null!;

    public List<Bodega> Bodegas { get; private set; } = [];

    public List<FilaPlano> Plano { get; private set; } = [];

    public int TotalProductos { get; private set; }

    public async Task OnGetAsync(CancellationToken ct)
    {
        Resumen = await consultas.ResumenAsync(ct);
        (Bodegas, Plano, TotalProductos) = await consultas.PlanoAsync(EnTabla ? int.MaxValue : FilasDelPlano, ct);
    }
}

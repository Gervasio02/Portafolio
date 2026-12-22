using System.Globalization;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Pages.Shared;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Rendering;

namespace BodegaNet.Pages.Movimientos;

public sealed class IndexModel(BodegaDbContext db, ConsultasInventario consultas) : FormularioMovimiento(db)
{
    public const int PorPagina = 50;
    private const int LimiteCsv = 10_000;

    [BindProperty(SupportsGet = true)]
    public int? ProductoId { get; set; }

    [BindProperty(SupportsGet = true)]
    public int? BodegaId { get; set; }

    [BindProperty(SupportsGet = true)]
    public TipoMovimiento? Tipo { get; set; }

    [BindProperty(SupportsGet = true)]
    public DateOnly? Desde { get; set; }

    [BindProperty(SupportsGet = true)]
    public DateOnly? Hasta { get; set; }

    public List<FilaMovimiento> Filas { get; private set; } = [];

    public Paginacion Paginas { get; private set; } = null!;

    public List<SelectListItem> OpcionesTipo { get; } =
        Enum.GetValues<TipoMovimiento>().Select(t => new SelectListItem(Formato.Tipo(t), t.ToString())).ToList();

    private FiltroMovimientos Filtro => new(ProductoId, BodegaId, Tipo, Desde, Hasta);

    public async Task OnGetAsync(int pagina = 1, CancellationToken ct = default)
    {
        await CargarOpcionesAsync(null, ct, todos: true);
        var total = await consultas.ContarMovimientosAsync(Filtro, ct);
        var actual = Paginacion.Ajustar(pagina, total, PorPagina);
        Filas = await consultas.MovimientosAsync(Filtro, PorPagina, (actual - 1) * PorPagina, ct);
        Paginas = new("/Movimientos/Index", actual, total, PorPagina, new Dictionary<string, string?>
        {
            ["productoId"] = ProductoId?.ToString(CultureInfo.InvariantCulture),
            ["bodegaId"] = BodegaId?.ToString(CultureInfo.InvariantCulture),
            ["tipo"] = Tipo?.ToString(),
            ["desde"] = Desde?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            ["hasta"] = Hasta?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        });
    }

    public async Task<IActionResult> OnGetCsvAsync(CancellationToken ct) =>
        File(ExportadorCsv.Movimientos(await consultas.MovimientosAsync(Filtro, LimiteCsv, 0, ct)),
            "text/csv; charset=utf-8", "movimientos.csv");
}

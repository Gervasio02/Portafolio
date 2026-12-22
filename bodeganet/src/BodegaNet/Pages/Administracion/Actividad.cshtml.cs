using System.Globalization;
using BodegaNet.Api;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Pages.Shared;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.Mvc.Rendering;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages.Administracion;

[Authorize(Policy = Politicas.Administrar)]
public sealed class ActividadModel(BodegaDbContext db) : PageModel
{
    private const int PorPagina = 50;
    private const int LimiteCsv = 10_000;

    [BindProperty(SupportsGet = true)]
    public int? UsuarioId { get; set; }

    [BindProperty(SupportsGet = true)]
    public CategoriaActividad? Categoria { get; set; }

    [BindProperty(SupportsGet = true)]
    public DateOnly? Desde { get; set; }

    [BindProperty(SupportsGet = true)]
    public DateOnly? Hasta { get; set; }

    public List<Actividad> Filas { get; private set; } = [];

    public Paginacion Paginas { get; private set; } = null!;

    public List<SelectListItem> OpcionesUsuarios { get; private set; } = [];

    public async Task OnGetAsync(int pagina = 1, CancellationToken ct = default)
    {
        OpcionesUsuarios = await db.Usuarios.AsNoTracking().OrderBy(u => u.Nombre)
            .Select(u => new SelectListItem(u.Nombre + " (" + u.Correo + ")", u.Id.ToString())).ToListAsync(ct);
        var total = await Consulta().CountAsync(ct);
        var actual = Paginacion.Ajustar(pagina, total, PorPagina);
        Paginas = new("/Administracion/Actividad", actual, total, PorPagina, new Dictionary<string, string?>
        {
            ["usuarioId"] = UsuarioId?.ToString(CultureInfo.InvariantCulture),
            ["categoria"] = Categoria?.ToString(),
            ["desde"] = Desde?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            ["hasta"] = Hasta?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        });
        Filas = await Consulta().OrderByDescending(a => a.Id).Skip((actual - 1) * PorPagina).Take(PorPagina).ToListAsync(ct);
    }

    public async Task<IActionResult> OnGetCsvAsync(CancellationToken ct) =>
        File(ExportadorCsv.Actividades(await Consulta().OrderByDescending(a => a.Id).Take(LimiteCsv).ToListAsync(ct)),
            "text/csv; charset=utf-8", "actividad.csv");

    private IQueryable<Actividad> Consulta()
    {
        var consulta = db.Actividades.AsNoTracking();
        if (UsuarioId is not null)
        {
            consulta = consulta.Where(a => a.UsuarioId == UsuarioId);
        }

        if (Categoria is not null)
        {
            consulta = consulta.Where(a => a.Categoria == Categoria);
        }

        if (Desde is { } desde)
        {
            var inicio = Formato.InicioDelDiaUtc(desde);
            consulta = consulta.Where(a => a.Fecha >= inicio);
        }

        if (Hasta is { } hasta && hasta < DateOnly.MaxValue)
        {
            var fin = Formato.InicioDelDiaUtc(hasta.AddDays(1));
            consulta = consulta.Where(a => a.Fecha < fin);
        }

        return consulta;
    }
}

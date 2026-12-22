using BodegaNet.Api;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages.Administracion.Usuarios;

[Authorize(Policy = Politicas.Administrar)]
public sealed class IndexModel(BodegaDbContext db, SesionActual sesion) : PageModel
{
    public List<Usuario> Filas { get; private set; } = [];

    public int? PropioId => sesion.UsuarioId;

    public async Task OnGetAsync(CancellationToken ct) =>
        Filas = await db.Usuarios.AsNoTracking().OrderByDescending(u => u.Activo).ThenBy(u => u.Nombre).ToListAsync(ct);
}

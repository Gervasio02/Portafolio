using BodegaNet.Api;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages.Administracion;

[Authorize(Policy = Politicas.Administrar)]
public sealed class IndexModel(BodegaDbContext db) : PageModel
{
    public int Activos { get; private set; }

    public int Administradores { get; private set; }

    public int Bodegas { get; private set; }

    public int Productos { get; private set; }

    public List<Actividad> Ultimas { get; private set; } = [];

    public async Task OnGetAsync(CancellationToken ct)
    {
        Activos = await db.Usuarios.CountAsync(u => u.Activo, ct);
        Administradores = await db.Usuarios.CountAsync(u => u.Activo && u.Rol == Roles.Administrador, ct);
        Bodegas = await db.Bodegas.CountAsync(b => b.Activa, ct);
        Productos = await db.Productos.CountAsync(p => p.Activo, ct);
        Ultimas = await db.Actividades.AsNoTracking().OrderByDescending(a => a.Id).Take(8).ToListAsync(ct);
    }
}

using BodegaNet.Api;
using BodegaNet.Datos;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages.Bodegas;

[Authorize(Policy = Politicas.Administrar)]
public sealed class EditarModel(BodegaDbContext db, ServicioCatalogo catalogo) : FormularioBodega(catalogo)
{
    public async Task<IActionResult> OnGetAsync(int id, CancellationToken ct)
    {
        var bodega = await db.Bodegas.AsNoTracking().SingleOrDefaultAsync(b => b.Id == id, ct);
        if (bodega is null)
        {
            return NotFound();
        }

        Datos = new() { Codigo = bodega.Codigo, Nombre = bodega.Nombre, Comuna = bodega.Comuna, Activa = bodega.Activa };
        return Page();
    }

    public Task<IActionResult> OnPostAsync(int id, CancellationToken ct) => GuardarAsync(id, Datos.Activa, ct);
}

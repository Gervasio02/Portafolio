using BodegaNet.Api;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BodegaNet.Pages.Bodegas;

[Authorize(Policy = Politicas.Administrar)]
public sealed class NuevaModel(ServicioCatalogo catalogo) : FormularioBodega(catalogo)
{
    public void OnGet()
    {
    }

    public Task<IActionResult> OnPostAsync(CancellationToken ct) => GuardarAsync(null, true, ct);
}

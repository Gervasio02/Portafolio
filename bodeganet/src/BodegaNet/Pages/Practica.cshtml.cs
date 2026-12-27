using BodegaNet.Api;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.RateLimiting;

namespace BodegaNet.Pages;

/// <summary>Controles del espacio de práctica: cambiar de perfil y volver a los datos de ejemplo.</summary>
[EnableRateLimiting(Politicas.Acceso)]
public sealed class PracticaModel(ServicioAcceso acceso) : PageModel
{
    public IActionResult OnGet() => User.EnPractica() ? Page() : NotFound();

    public async Task<IActionResult> OnPostPerfilAsync(string? rol, string? volver, CancellationToken ct)
    {
        if (!User.EnPractica())
        {
            return NotFound();
        }

        var usuario = await acceso.EntrarComoInvitadoAsync(HttpContext, rol, ct);
        if (usuario is null)
        {
            TempData["Atencion"] = "Ese usuario ya no está activo con ese rol en tu copia. Corrígelo en Usuarios y roles o empieza de nuevo.";
        }

        return Url.IsLocalUrl(volver) ? LocalRedirect(volver) : Redirect("/");
    }

    public async Task<IActionResult> OnPostReiniciarAsync(CancellationToken ct)
    {
        if (!User.EnPractica())
        {
            return NotFound();
        }

        try
        {
            await acceso.ReiniciarEspacioAsync(HttpContext, ct);
        }
        catch (ReglaInventarioException ex)
        {
            TempData["Atencion"] = ex.Message;
            return Redirect("/");
        }

        TempData["Aviso"] = "Listo: tienes una copia nueva con los datos de ejemplo.";
        return Redirect("/");
    }
}

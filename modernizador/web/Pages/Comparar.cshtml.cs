using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Modernizador.Web.Pages;

internal sealed class CompararModel(Motores motores, Limites limites) : PageModel
{
    public Limites Limites { get; } = limites;

    public Solicitud Solicitud { get; private set; } = null!;

    /// <summary>Null si el formulario tiene errores o el motor antiguo está ocupado.</summary>
    public Hojas? Hojas { get; private set; }

    public async Task OnGetAsync(CancellationToken cancelacion)
    {
        Solicitud = Solicitud.Leer(Request.Query, Limites);
        ViewData["Estado"] = Solicitud.Ejemplo?.Id ?? "propio";
        if (Solicitud.Credito is not { } credito)
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }
        try
        {
            Hojas = Hojas.Comparar("Antiguo", "Nuevo", await motores.Antiguo(credito, cancelacion), motores.Nuevo(credito));
        }
        catch (MotorOcupadoException)
        {
            Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        }
    }
}

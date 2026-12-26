using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace BodegaNet.Pages;

/// <summary>Explica las respuestas de error que antes llegaban como una página en blanco.</summary>
[AllowAnonymous]
[IgnoreAntiforgeryToken]
[ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
public sealed class EstadoModel : PageModel
{
    public string Titulo { get; private set; } = "";

    public string Detalle { get; private set; } = "";

    public string Destino { get; private set; } = "/";

    public string Accion { get; private set; } = "Volver al inicio";

    public void OnGet(int codigo)
    {
        (Titulo, Detalle) = codigo switch
        {
            400 => ("El formulario venció", "Pasó mucho tiempo abierto o tu sesión cambió en otra pestaña. No se guardó nada: vuelve a abrirlo y envíalo otra vez."),
            404 => ("No encontramos esa página", "La dirección no existe o el producto, la bodega o la cuenta ya no están disponibles."),
            405 => ("Esa página no admite esta acción", "Vuelve al inicio y entra desde el menú."),
            429 => ("Demasiados intentos seguidos", "Por seguridad hay que esperar cinco minutos antes de volver a intentarlo."),
            _ => ("No se pudo completar la solicitud", "Vuelve al inicio e inténtalo de nuevo."),
        };
        if (codigo == 429)
        {
            (Destino, Accion) = ("/Login", "Volver a BodegaNet");
        }

        Response.StatusCode = codigo is >= 400 and <= 599 ? codigo : StatusCodes.Status404NotFound;
    }

    public void OnPost(int codigo) => OnGet(codigo);
}

using System.ComponentModel.DataAnnotations;
using BodegaNet.Api;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.RateLimiting;

namespace BodegaNet.Pages;

[AllowAnonymous]
[EnableRateLimiting(Politicas.Acceso)]
public sealed class LoginModel(ServicioAcceso acceso) : PageModel
{
    [BindProperty]
    public DatosLogin Datos { get; set; } = new();

    [BindProperty(SupportsGet = true)]
    public string? ReturnUrl { get; set; }

    /// <summary>Los usuarios públicos solo se muestran cuando cada visitante recibe su propia copia.</summary>
    public bool MuestraPerfiles => acceso.PermiteElegirPerfil;

    /// <summary>Por qué se cerró la sesión anterior, si fue la app quien la cerró.</summary>
    public string? Motivo { get; private set; }

    public IActionResult OnGet(string? motivo)
    {
        if (User.Identity?.IsAuthenticated == true)
        {
            return Redirect(Destino());
        }

        Motivo = motivo switch
        {
            "practica" => "Tu copia de práctica venció. Entra de nuevo y tendrás otra con los datos de ejemplo.",
            "cuenta" => "Tu sesión se cerró porque cambiaron los permisos o la clave de la cuenta. Vuelve a entrar.",
            _ => null,
        };
        return Page();
    }

    public async Task<IActionResult> OnPostAsync(CancellationToken ct)
    {
        if (!ModelState.IsValid)
        {
            return Page();
        }

        return await EntrarAsync(() => acceso.EntrarConClaveAsync(HttpContext, Datos.Correo!, Datos.Clave!, ct), "Correo o clave incorrectos.");
    }

    public async Task<IActionResult> OnPostInvitadoAsync(string? rol, CancellationToken ct)
    {
        ModelState.Clear();
        return await EntrarAsync(() => acceso.EntrarComoInvitadoAsync(HttpContext, rol, ct), MuestraPerfiles
            ? "Ese usuario ya no está activo con ese rol en tu copia. Entra como administrador y corrígelo en Usuarios y roles."
            : "Los usuarios de demostración no están disponibles.");
    }

    private async Task<IActionResult> EntrarAsync(Func<Task<Usuario?>> entrar, string rechazo)
    {
        try
        {
            if (await entrar() is not null)
            {
                return Redirect(Destino());
            }

            ModelState.AddModelError(string.Empty, rechazo);
        }
        catch (EspaciosAgotadosException ex)
        {
            ModelState.AddModelError(string.Empty, ex.Message);
        }

        return Page();
    }

    // Solo se vuelve a rutas locales, para no abrir una redirección a otro sitio.
    private string Destino() => !string.IsNullOrEmpty(ReturnUrl) && Url.IsLocalUrl(ReturnUrl) ? ReturnUrl : "/";

    public sealed class DatosLogin
    {
        [Required(ErrorMessage = "Escribe tu correo.")]
        [EmailAddress(ErrorMessage = "El correo no tiene un formato válido.")]
        [StringLength(120, ErrorMessage = "El correo es demasiado largo.")]
        public string? Correo { get; set; }

        [Required(ErrorMessage = "Escribe tu clave.")]
        [StringLength(100, ErrorMessage = "La clave es demasiado larga.")]
        public string? Clave { get; set; }
    }
}

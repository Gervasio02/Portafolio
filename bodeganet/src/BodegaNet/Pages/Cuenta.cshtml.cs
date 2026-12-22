using System.ComponentModel.DataAnnotations;
using BodegaNet.Api;
using BodegaNet.Ayudas;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages;

[EnableRateLimiting(Politicas.Acceso)]
public sealed class CuentaModel(BodegaDbContext db, ServicioUsuarios usuarios, SesionActual sesion) : PageModel
{
    [BindProperty]
    public DatosClave Datos { get; set; } = new();

    public string Correo { get; private set; } = "";

    public bool TieneClave { get; private set; }

    public Task OnGetAsync(CancellationToken ct) => CargarAsync(ct);

    public async Task<IActionResult> OnPostAsync(CancellationToken ct)
    {
        if (ModelState.IsValid)
        {
            try
            {
                var usuario = await usuarios.CambiarClavePropiaAsync(sesion.UsuarioId!.Value, Datos.Actual, Datos.Nueva, ct);
                // Las demás sesiones se cierran; esta sigue abierta con el sello nuevo.
                await ServicioAcceso.FirmarAsync(HttpContext, usuario, sesion.EspacioId);
                TempData["Aviso"] = "Clave cambiada. Las otras sesiones de tu cuenta se cerraron.";
                return RedirectToPage();
            }
            catch (ReglaInventarioException ex)
            {
                ModelState.AgregarRegla(ex);
            }
        }

        await CargarAsync(ct);
        return Page();
    }

    private async Task CargarAsync(CancellationToken ct)
    {
        var usuario = await db.Usuarios.AsNoTracking().SingleAsync(u => u.Id == sesion.UsuarioId, ct);
        Correo = usuario.Correo;
        TieneClave = usuario.ClaveHash.Length > 0;
    }

    public sealed class DatosClave
    {
        [Display(Name = "Clave actual")]
        [Required(ErrorMessage = "Escribe tu clave actual.")]
        public string? Actual { get; set; }

        [Display(Name = "Clave nueva")]
        [Required(ErrorMessage = "Escribe la clave nueva.")]
        public string? Nueva { get; set; }

        [Display(Name = "Repite la clave nueva")]
        [Compare(nameof(Nueva), ErrorMessage = "No coincide con la clave nueva.")]
        [Required(ErrorMessage = "Repite la clave nueva.")]
        public string? Repetida { get; set; }
    }
}

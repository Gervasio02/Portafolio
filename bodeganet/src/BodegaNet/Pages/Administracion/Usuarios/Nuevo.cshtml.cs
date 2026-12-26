using System.ComponentModel.DataAnnotations;
using BodegaNet.Api;
using BodegaNet.Ayudas;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace BodegaNet.Pages.Administracion.Usuarios;

[Authorize(Policy = Politicas.Administrar)]
public sealed class NuevoModel(ServicioUsuarios usuarios) : PageModel
{
    [BindProperty]
    public DatosCuenta Datos { get; set; } = new();

    public void OnGet()
    {
    }

    public async Task<IActionResult> OnPostAsync(CancellationToken ct)
    {
        if (!ModelState.IsValid)
        {
            return Page();
        }

        try
        {
            var usuario = await usuarios.CrearAsync(Datos.Nombre, Datos.Correo, Datos.Rol, Datos.Clave, ct);
            TempData["Aviso"] = $"Cuenta creada: {usuario.Nombre} ya puede entrar con {usuario.Correo}.";
            TempData["Hecho"] = "cuenta";
            return RedirectToPage("/Administracion/Usuarios/Index");
        }
        catch (ReglaInventarioException ex)
        {
            ModelState.AgregarRegla(ex);
            return Page();
        }
    }

    public sealed class DatosCuenta
    {
        [Required(ErrorMessage = "Escribe el nombre de la persona.")]
        public string? Nombre { get; set; }

        [Required(ErrorMessage = "Escribe el correo con el que va a entrar.")]
        public string? Correo { get; set; }

        [Required(ErrorMessage = "Elige un rol.")]
        public string? Rol { get; set; }

        [Display(Name = "Clave inicial")]
        [Required(ErrorMessage = "Asigna una clave inicial.")]
        public string? Clave { get; set; }
    }
}

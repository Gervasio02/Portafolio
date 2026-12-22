using BodegaNet.Api;
using BodegaNet.Ayudas;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages.Administracion.Usuarios;

[Authorize(Policy = Politicas.Administrar)]
public sealed class EditarModel(BodegaDbContext db, ServicioUsuarios usuarios, SesionActual sesion) : PageModel
{
    [BindProperty]
    public DatosEdicion Datos { get; set; } = new();

    public Usuario Cuenta { get; private set; } = null!;

    public bool EsPropia => Cuenta.Id == sesion.UsuarioId;

    public async Task<IActionResult> OnGetAsync(int id, CancellationToken ct)
    {
        if (!await CargarAsync(id, ct))
        {
            return NotFound();
        }

        Datos = new() { Nombre = Cuenta.Nombre, Rol = Cuenta.Rol, Activo = Cuenta.Activo };
        return Page();
    }

    public async Task<IActionResult> OnPostAsync(int id, CancellationToken ct)
    {
        if (!await CargarAsync(id, ct))
        {
            return NotFound();
        }

        try
        {
            await usuarios.EditarAsync(id, Datos.Nombre, Datos.Rol, Datos.Activo, ct);
        }
        catch (ReglaInventarioException ex)
        {
            ModelState.AgregarRegla(ex);
            return Page();
        }

        TempData["Aviso"] = $"Guardaste los cambios de {Datos.Nombre!.Trim()}.";
        return RedirectToPage("/Administracion/Usuarios/Index");
    }

    public async Task<IActionResult> OnPostClaveAsync(int id, CancellationToken ct)
    {
        if (!await CargarAsync(id, ct))
        {
            return NotFound();
        }

        if (EsPropia)
        {
            // La propia clave se cambia en «Mi cuenta», donde se pide la actual.
            return RedirectToPage("/Cuenta");
        }

        try
        {
            await usuarios.RestablecerClaveAsync(id, Datos.Clave, ct);
        }
        catch (ReglaInventarioException ex)
        {
            // Este formulario no envía los datos de arriba: se vuelven a mostrar los guardados.
            ModelState.Clear();
            Datos = new() { Nombre = Cuenta.Nombre, Rol = Cuenta.Rol, Activo = Cuenta.Activo };
            ModelState.AgregarRegla(ex);
            return Page();
        }

        TempData["Aviso"] = $"{Cuenta.Nombre} tiene una clave nueva y debe volver a entrar.";
        return RedirectToPage("/Administracion/Usuarios/Index");
    }

    private async Task<bool> CargarAsync(int id, CancellationToken ct)
    {
        var usuario = await db.Usuarios.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id, ct);
        if (usuario is null)
        {
            return false;
        }

        Cuenta = usuario;
        return true;
    }

    public sealed class DatosEdicion
    {
        public string? Nombre { get; set; }

        public string? Rol { get; set; }

        [System.ComponentModel.DataAnnotations.Display(Name = "Puede entrar a BodegaNet")]
        public bool Activo { get; set; }

        public string? Clave { get; set; }
    }
}

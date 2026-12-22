using System.ComponentModel.DataAnnotations;
using BodegaNet.Ayudas;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace BodegaNet.Pages.Bodegas;

/// <summary>Campos y guardado comunes a crear y editar una bodega.</summary>
public abstract class FormularioBodega(ServicioCatalogo catalogo) : PageModel
{
    [BindProperty]
    public DatosBodega Datos { get; set; } = new();

    protected async Task<IActionResult> GuardarAsync(int? id, bool activa, CancellationToken ct)
    {
        if (!ModelState.IsValid)
        {
            return Page();
        }

        try
        {
            var bodega = await catalogo.GuardarBodegaAsync(id, new(Datos.Codigo, Datos.Nombre, Datos.Comuna, activa), ct);
            TempData["Aviso"] = id is null ? $"Creaste la bodega {bodega.Codigo}." : $"Guardaste los cambios de {bodega.Nombre}.";
            return RedirectToPage("/Bodegas/Index", new { bodegaId = bodega.Id });
        }
        catch (NoEncontradoException)
        {
            return NotFound();
        }
        catch (ReglaInventarioException ex)
        {
            ModelState.AgregarRegla(ex);
            return Page();
        }
    }

    public sealed class DatosBodega
    {
        [Display(Name = "Código")]
        [Required(ErrorMessage = "El código es obligatorio.")]
        [RegularExpression("^[A-Za-z0-9-]{2,12}$", ErrorMessage = "Usa de 2 a 12 letras, números o guiones.")]
        public string? Codigo { get; set; }

        [Required(ErrorMessage = "El nombre es obligatorio.")]
        [StringLength(80, ErrorMessage = "El nombre admite hasta 80 caracteres.")]
        public string? Nombre { get; set; }

        [Required(ErrorMessage = "La comuna es obligatoria.")]
        [StringLength(60, ErrorMessage = "La comuna admite hasta 60 caracteres.")]
        public string? Comuna { get; set; }

        [Display(Name = "Abierta: acepta movimientos")]
        public bool Activa { get; set; } = true;
    }
}

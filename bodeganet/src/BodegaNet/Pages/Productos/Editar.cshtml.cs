using System.ComponentModel.DataAnnotations;
using BodegaNet.Api;
using BodegaNet.Ayudas;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages.Productos;

[Authorize(Policy = Politicas.Administrar)]
public sealed class EditarModel(BodegaDbContext db, ServicioCatalogo catalogo) : PageModel
{
    [BindProperty]
    public DatosProducto Datos { get; set; } = new();

    public int? Id { get; private set; }

    public async Task<IActionResult> OnGetAsync(int? id, CancellationToken ct)
    {
        Id = id;
        if (id is null)
        {
            return Page();
        }

        var producto = await db.Productos.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, ct);
        if (producto is null)
        {
            return NotFound();
        }

        Datos = new DatosProducto
        {
            Sku = producto.Sku,
            Nombre = producto.Nombre,
            Unidad = producto.Unidad,
            StockMinimo = producto.StockMinimo,
            Activo = producto.Activo,
        };
        return Page();
    }

    public async Task<IActionResult> OnPostAsync(int? id, CancellationToken ct)
    {
        Id = id;
        foreach (var (campo, mensajes) in ValidacionProducto.Validar(Datos.Sku, Datos.Nombre, Datos.Unidad, Datos.StockMinimo ?? 0))
        {
            // Si el campo ya tiene un error (por ejemplo, vacío), no se repite el mensaje.
            if (ModelState[$"Datos.{campo}"]?.Errors.Count > 0)
            {
                continue;
            }

            foreach (var mensaje in mensajes)
            {
                ModelState.AddModelError($"Datos.{campo}", mensaje);
            }
        }

        if (!ModelState.IsValid)
        {
            return Page();
        }

        try
        {
            var producto = await catalogo.GuardarProductoAsync(
                id, new(Datos.Sku, Datos.Nombre, Datos.Unidad, Datos.StockMinimo ?? 0, id is null || Datos.Activo), ct);
            TempData["Aviso"] = id is null ? $"Creaste {producto.Sku}. Ya puedes recibir unidades." : $"Guardaste los cambios de {producto.Sku}.";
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

        return RedirectToPage("/Productos/Index");
    }

    public sealed class DatosProducto
    {
        [Display(Name = "SKU")]
        [Required(ErrorMessage = "El SKU es obligatorio.")]
        public string? Sku { get; set; }

        [Required(ErrorMessage = "El nombre es obligatorio.")]
        public string? Nombre { get; set; }

        [Required(ErrorMessage = "La unidad es obligatoria.")]
        public string? Unidad { get; set; }

        [Display(Name = "Stock mínimo")]
        [Required(ErrorMessage = "Indica el stock mínimo (puede ser 0).")]
        public int? StockMinimo { get; set; }

        [Display(Name = "Activo")]
        public bool Activo { get; set; } = true;
    }
}

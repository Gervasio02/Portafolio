using System.ComponentModel.DataAnnotations;
using BodegaNet.Api;
using BodegaNet.Datos;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BodegaNet.Pages.Movimientos;

[Authorize(Policy = Politicas.Mover)]
public sealed class EntradaModel(BodegaDbContext db, ServicioInventario inventario) : FormularioMovimiento(db)
{
    [BindProperty]
    public DatosEntrada Datos { get; set; } = new();

    public async Task OnGetAsync(int? productoId, int? bodegaId, CancellationToken ct)
    {
        Datos.ProductoId = productoId;
        Datos.BodegaId = bodegaId;
        await CargarOpcionesAsync(productoId, ct);
    }

    public async Task<IActionResult> OnPostAsync(CancellationToken ct)
    {
        var costo = 0m;
        if (!string.IsNullOrWhiteSpace(Datos.CostoUnitario) && (!MontoChileno.Leer(Datos.CostoUnitario, out costo) || costo <= 0))
        {
            ModelState.AddModelError("Datos.CostoUnitario", "Escribe un costo mayor que cero, como 1.250 o 1.250,50.");
        }

        if (!ModelState.IsValid)
        {
            await CargarOpcionesAsync(Datos.ProductoId, ct);
            return Page();
        }

        var productoId = Datos.ProductoId!.Value;
        var bodegaId = Datos.BodegaId!.Value;
        return await RegistrarAsync(productoId, bodegaId, "entrada", $"Recibiste {Formato.Numero(Datos.Cantidad!.Value)} unidades. Ya están en el saldo.", () =>
            inventario.RegistrarEntradaAsync(
                new SolicitudEntrada(productoId, bodegaId, Datos.Cantidad!.Value, costo, Datos.Referencia, OperacionId),
                User.Nombre(), null, ct), ct);
    }

    public sealed class DatosEntrada
    {
        [Display(Name = "Producto")]
        [Required(ErrorMessage = "Elige un producto.")]
        public int? ProductoId { get; set; }

        [Display(Name = "Bodega")]
        [Required(ErrorMessage = "Elige una bodega.")]
        public int? BodegaId { get; set; }

        [Required(ErrorMessage = "Indica la cantidad.")]
        [Range(1, ServicioInventario.CantidadMaxima, ErrorMessage = "La cantidad debe estar entre 1 y 1.000.000.")]
        public int? Cantidad { get; set; }

        [Display(Name = "Costo unitario")]
        [Required(ErrorMessage = "Indica el costo unitario.")]
        public string? CostoUnitario { get; set; }

        [Display(Name = "Documento o referencia (opcional)")]
        [StringLength(120, ErrorMessage = "La referencia admite hasta 120 caracteres.")]
        public string? Referencia { get; set; }
    }
}

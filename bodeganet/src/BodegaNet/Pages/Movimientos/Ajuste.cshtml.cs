using System.ComponentModel.DataAnnotations;
using BodegaNet.Api;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BodegaNet.Pages.Movimientos;

[Authorize(Policy = Politicas.Mover)]
public sealed class AjusteModel(BodegaDbContext db, ServicioInventario inventario) : FormularioMovimiento(db)
{
    [BindProperty]
    public DatosAjuste Datos { get; set; } = new();

    public async Task OnGetAsync(int? productoId, int? bodegaId, CancellationToken ct)
    {
        Datos.ProductoId = productoId;
        Datos.BodegaId = bodegaId;
        await CargarOpcionesAsync(productoId, ct);
    }

    public async Task<IActionResult> OnPostAsync(CancellationToken ct)
    {
        if (!ModelState.IsValid)
        {
            await CargarOpcionesAsync(Datos.ProductoId, ct);
            return Page();
        }

        var productoId = Datos.ProductoId!.Value;
        var bodegaId = Datos.BodegaId!.Value;
        return await RegistrarAsync(productoId, bodegaId, "conteo", $"Conteo corregido: el saldo quedó en {Formato.Numero(Datos.Contado!.Value)}.", async () =>
        {
            try
            {
                await inventario.RegistrarConteoAsync(
                    new SolicitudConteo(productoId, bodegaId, Datos.Contado!.Value, Datos.SaldoVisto, Datos.Motivo, OperacionId),
                    User.Nombre(), ct);
            }
            catch (SaldoCambioException ex)
            {
                // El próximo envío se compara con el saldo que la persona acaba de ver en el mensaje.
                ModelState.Remove("Datos.SaldoVisto");
                Datos.SaldoVisto = ex.Actual;
                throw;
            }
        }, ct);
    }

    public sealed class DatosAjuste
    {
        [Display(Name = "Producto")]
        [Required(ErrorMessage = "Elige un producto.")]
        public int? ProductoId { get; set; }

        [Display(Name = "Bodega")]
        [Required(ErrorMessage = "Elige una bodega.")]
        public int? BodegaId { get; set; }

        [Display(Name = "Unidades contadas en el rack")]
        [Required(ErrorMessage = "Escribe cuántas unidades contaste (puede ser 0).")]
        [Range(0, ServicioInventario.CantidadMaxima, ErrorMessage = "Lo contado debe estar entre 0 y 1.000.000.")]
        public int? Contado { get; set; }

        /// <summary>Saldo que mostraba la pantalla al contar; lo completa el script.</summary>
        public int? SaldoVisto { get; set; }

        [Display(Name = "Motivo de la diferencia")]
        [Required(ErrorMessage = "Indica el motivo de la diferencia.")]
        [StringLength(120, ErrorMessage = "El motivo admite hasta 120 caracteres.")]
        public string? Motivo { get; set; }
    }
}

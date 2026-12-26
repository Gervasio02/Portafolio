using BodegaNet.Ayudas;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.Mvc.Rendering;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Pages.Movimientos;

/// <summary>Base de los formularios de movimiento: listas de selección y manejo de errores.</summary>
public abstract class FormularioMovimiento : PageModel
{
    protected FormularioMovimiento(BodegaDbContext db) => Db = db;

    protected BodegaDbContext Db { get; }

    public List<SelectListItem> OpcionesProductos { get; private set; } = [];

    public List<SelectListItem> OpcionesBodegas { get; private set; } = [];

    /// <summary>Identifica este envío: un doble clic manda el mismo valor y se registra una sola vez.</summary>
    [BindProperty]
    public Guid OperacionId { get; set; } = Guid.NewGuid();

    /// <summary>Fecha de hoy en Chile, como la escribiría quien llena la hoja.</summary>
    public string Hoy { get; } = Formato.HoraChile(DateTime.UtcNow).ToString("dd-MM-yyyy", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>Saldos actuales para mostrar junto al formulario.</summary>
    public List<FilaExistencia> Saldos { get; private set; } = [];

    public async Task<IActionResult> OnGetDisponibilidadAsync(int productoId, int bodegaId, CancellationToken ct)
    {
        var unidad = await Db.Productos.AsNoTracking()
            .Where(p => p.Id == productoId && p.Activo)
            .Select(p => p.Unidad)
            .SingleOrDefaultAsync(ct);
        if (unidad is null || !await Db.Bodegas.AnyAsync(b => b.Id == bodegaId && b.Activa, ct))
        {
            return NotFound();
        }

        var saldo = await Db.Existencias.AsNoTracking()
            .Where(e => e.ProductoId == productoId && e.BodegaId == bodegaId)
            .Select(e => new { e.Cantidad, e.CostoPromedio })
            .SingleOrDefaultAsync(ct);
        Response.Headers.CacheControl = "no-store";
        return new JsonResult(new { cantidad = saldo?.Cantidad ?? 0, unidad, costoPromedio = saldo?.CostoPromedio ?? 0 });
    }

    /// <param name="productoId">Producto elegido, para mostrar sus saldos.</param>
    /// <param name="todos">Incluye productos inactivos y bodegas cerradas: sirven para consultar, no para registrar.</param>
    /// <param name="ct">Cancelación.</param>
    protected async Task CargarOpcionesAsync(int? productoId, CancellationToken ct, bool todos = false)
    {
        OpcionesProductos = await Db.Productos.AsNoTracking()
            .Where(p => p.Activo || todos)
            .OrderBy(p => p.Sku)
            .Select(p => new SelectListItem(p.Sku + " " + p.Nombre + (p.Activo ? "" : " (inactivo)"), p.Id.ToString()))
            .ToListAsync(ct);
        OpcionesBodegas = await Db.Bodegas.AsNoTracking()
            .Where(b => b.Activa || todos)
            .OrderBy(b => b.Codigo)
            .Select(b => new SelectListItem(b.Codigo + " " + b.Nombre + (b.Activa ? "" : " (cerrada)"), b.Id.ToString()))
            .ToListAsync(ct);
        if (productoId is not null)
        {
            Saldos = (await new ConsultasInventario(Db).ExistenciasAsync(null, ct))
                .Where(e => e.ProductoId == productoId)
                .ToList();
        }
    }

    /// <summary>
    /// Ejecuta el registro; si una regla de negocio lo impide, vuelve a mostrar
    /// el formulario con el mensaje. Si funciona, lleva al kardex y deja en
    /// <paramref name="hecho"/> qué faena se completó, para que avance la guía.
    /// </summary>
    protected async Task<IActionResult> RegistrarAsync(
        int productoId, int bodegaId, string hecho, string aviso, Func<Task> registrar, CancellationToken ct)
    {
        try
        {
            await registrar();
        }
        catch (OperacionRepetidaException)
        {
            TempData["Atencion"] = "Este formulario ya se había enviado, así que el movimiento quedó registrado una sola vez. "
                + "Si querías registrar otro igual, abre un formulario nuevo.";
            return RedirectToPage("/Kardex", new { productoId, bodegaId });
        }
        catch (ReglaInventarioException ex)
        {
            ModelState.AgregarRegla(ex);
            await CargarOpcionesAsync(productoId, ct);
            return Page();
        }

        TempData["Aviso"] = aviso;
        TempData["Hecho"] = hecho;
        return RedirectToPage("/Kardex", new { productoId, bodegaId });
    }
}

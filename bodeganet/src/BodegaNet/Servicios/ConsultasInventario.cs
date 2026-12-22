using BodegaNet.Datos;
using BodegaNet.Dominio;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Servicios;

public sealed record FilaExistencia(
    int ProductoId, string Sku, string Producto, string Unidad,
    int BodegaId, string Bodega, int Cantidad, decimal CostoPromedio, decimal Valor);

public sealed record FilaProducto(
    int Id, string Sku, string Nombre, string Unidad, int StockMinimo, bool Activo, long StockTotal, decimal Valor)
{
    public bool BajoMinimo => Activo && StockTotal < StockMinimo;
}

public sealed record FilaAlerta(int ProductoId, string Sku, string Producto, string Unidad, long StockTotal, int StockMinimo)
{
    public long Faltante => StockMinimo - StockTotal;
}

public sealed record FilaMovimiento(
    int Id, DateTime Fecha, TipoMovimiento Tipo, int ProductoId, string Sku, string Producto,
    int BodegaId, string Bodega, int Cantidad, decimal CostoUnitario, int SaldoCantidad,
    decimal SaldoCostoPromedio, decimal SaldoValor, string? Referencia, string Usuario)
{
    public int Entrada => Cantidad > 0 ? Cantidad : 0;

    public int Salida => Cantidad < 0 ? -Cantidad : 0;
}

public sealed record ValorBodega(int BodegaId, string Codigo, string Nombre, string Comuna, long Unidades, decimal Valor, bool Activa);

public sealed record Resumen(
    decimal ValorTotal, int Productos, long Unidades, IReadOnlyList<ValorBodega> Bodegas,
    IReadOnlyList<FilaAlerta> Alertas, IReadOnlyList<FilaMovimiento> Ultimos);

/// <summary>Fila del plano de existencias: un producto y su cantidad en cada bodega, en el orden de las bodegas.</summary>
public sealed record FilaPlano(int ProductoId, string Sku, string Producto, string Unidad, int StockMinimo, long Total, IReadOnlyList<int?> Celdas)
{
    public bool BajoMinimo => Total < StockMinimo;
}

public sealed record FiltroMovimientos(
    int? ProductoId = null, int? BodegaId = null, TipoMovimiento? Tipo = null, DateOnly? Desde = null, DateOnly? Hasta = null);

/// <summary>
/// Consultas de solo lectura. Los montos se suman en memoria porque SQLite
/// guarda los decimales como texto y no los agrega con exactitud.
/// </summary>
public sealed class ConsultasInventario(BodegaDbContext db)
{
    public async Task<Resumen> ResumenAsync(CancellationToken ct = default)
    {
        var existencias = await ExistenciasAsync(null, ct);
        var bodegas = await db.Bodegas.AsNoTracking().OrderBy(b => b.Codigo).ToListAsync(ct);
        var porBodega = bodegas
            .Select(b =>
            {
                var filas = existencias.Where(e => e.BodegaId == b.Id).ToList();
                return new ValorBodega(b.Id, b.Codigo, b.Nombre, b.Comuna, filas.Sum(f => (long)f.Cantidad), filas.Sum(f => f.Valor), b.Activa);
            })
            .ToList();
        var productos = await db.Productos.CountAsync(p => p.Activo, ct);
        return new Resumen(
            existencias.Sum(e => e.Valor),
            productos,
            existencias.Sum(e => (long)e.Cantidad),
            porBodega,
            await AlertasAsync(ct),
            await MovimientosAsync(new FiltroMovimientos(), 8, 0, ct));
    }

    public async Task<List<FilaExistencia>> ExistenciasAsync(int? bodegaId, CancellationToken ct = default)
    {
        var consulta = db.Existencias.AsNoTracking();
        if (bodegaId is not null)
        {
            consulta = consulta.Where(e => e.BodegaId == bodegaId);
        }

        var filas = await consulta
            .Select(e => new
            {
                e.ProductoId,
                e.Producto!.Sku,
                Producto = e.Producto.Nombre,
                e.Producto.Unidad,
                e.BodegaId,
                Bodega = e.Bodega!.Nombre,
                e.Cantidad,
                e.CostoPromedio,
            })
            .ToListAsync(ct);

        return filas
            .Select(f => new FilaExistencia(
                f.ProductoId, f.Sku, f.Producto, f.Unidad, f.BodegaId, f.Bodega,
                f.Cantidad, f.CostoPromedio, Math.Round(f.Cantidad * f.CostoPromedio, 2)))
            .OrderBy(f => f.Sku, StringComparer.Ordinal)
            .ThenBy(f => f.Bodega, StringComparer.Ordinal)
            .ToList();
    }

    public async Task<List<FilaProducto>> ProductosAsync(CancellationToken ct = default)
    {
        var productos = await db.Productos.AsNoTracking().OrderBy(p => p.Sku).ToListAsync(ct);
        var existencias = (await ExistenciasAsync(null, ct)).ToLookup(e => e.ProductoId);
        return productos
            .Select(p =>
            {
                var filas = existencias[p.Id].ToList();
                return new FilaProducto(p.Id, p.Sku, p.Nombre, p.Unidad, p.StockMinimo, p.Activo,
                    filas.Sum(f => (long)f.Cantidad), filas.Sum(f => f.Valor));
            })
            .ToList();
    }

    /// <summary>Productos activos cuyo stock total (todas las bodegas) está bajo el mínimo.</summary>
    public async Task<List<FilaAlerta>> AlertasAsync(CancellationToken ct = default)
    {
        var totales = await db.Existencias.AsNoTracking()
            .GroupBy(e => e.ProductoId)
            .Select(g => new { ProductoId = g.Key, Total = g.Sum(e => (long)e.Cantidad) })
            .ToDictionaryAsync(x => x.ProductoId, x => x.Total, ct);
        var productos = await db.Productos.AsNoTracking().Where(p => p.Activo).ToListAsync(ct);
        return productos
            .Select(p => new FilaAlerta(p.Id, p.Sku, p.Nombre, p.Unidad, totales.GetValueOrDefault(p.Id), p.StockMinimo))
            .Where(a => a.StockTotal < a.StockMinimo)
            .OrderBy(a => (double)a.StockTotal / a.StockMinimo)
            .ThenBy(a => a.Sku, StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>
    /// Plano de existencias para el inicio: primero lo que está bajo el mínimo,
    /// después lo que queda más cerca de su mínimo.
    /// </summary>
    public async Task<(List<Bodega> Bodegas, List<FilaPlano> Filas, int Productos)> PlanoAsync(int limite, CancellationToken ct = default)
    {
        var bodegas = await db.Bodegas.AsNoTracking().Where(b => b.Activa).OrderBy(b => b.Codigo).ToListAsync(ct);
        var productos = await db.Productos.AsNoTracking().Where(p => p.Activo).ToListAsync(ct);
        var saldos = (await db.Existencias.AsNoTracking()
                .Select(e => new { e.ProductoId, e.BodegaId, e.Cantidad })
                .ToListAsync(ct))
            .ToLookup(e => e.ProductoId);
        var filas = productos
            .Select(p => new FilaPlano(p.Id, p.Sku, p.Nombre, p.Unidad, p.StockMinimo,
                saldos[p.Id].Sum(e => (long)e.Cantidad),
                bodegas.Select(b => saldos[p.Id].FirstOrDefault(e => e.BodegaId == b.Id)?.Cantidad).ToList()))
            .OrderBy(f => f.StockMinimo == 0 ? double.MaxValue : (double)f.Total / f.StockMinimo)
            .ThenBy(f => f.Sku, StringComparer.Ordinal)
            .Take(limite)
            .ToList();
        return (bodegas, filas, productos.Count);
    }

    public Task<int> ContarMovimientosAsync(FiltroMovimientos filtro, CancellationToken ct = default) =>
        Filtrar(filtro).CountAsync(ct);

    public Task<List<FilaMovimiento>> MovimientosAsync(FiltroMovimientos filtro, int limite, int saltar = 0, CancellationToken ct = default) =>
        Proyectar(Filtrar(filtro).OrderByDescending(m => m.Id).Skip(saltar).Take(limite)).ToListAsync(ct);

    private IQueryable<Movimiento> Filtrar(FiltroMovimientos f)
    {
        var consulta = db.Movimientos.AsNoTracking();
        if (f.ProductoId is not null)
        {
            consulta = consulta.Where(m => m.ProductoId == f.ProductoId);
        }

        if (f.BodegaId is not null)
        {
            consulta = consulta.Where(m => m.BodegaId == f.BodegaId);
        }

        if (f.Tipo is not null)
        {
            consulta = consulta.Where(m => m.Tipo == f.Tipo);
        }

        if (f.Desde is { } desde)
        {
            var inicio = Formato.InicioDelDiaUtc(desde);
            consulta = consulta.Where(m => m.Fecha >= inicio);
        }

        if (f.Hasta is { } hasta && hasta < DateOnly.MaxValue)
        {
            var fin = Formato.InicioDelDiaUtc(hasta.AddDays(1));
            consulta = consulta.Where(m => m.Fecha < fin);
        }

        return consulta;
    }

    /// <summary>Kardex de un producto en una bodega, en orden cronológico.</summary>
    public Task<List<FilaMovimiento>> KardexAsync(int productoId, int bodegaId, CancellationToken ct = default) =>
        Proyectar(db.Movimientos.AsNoTracking()
                .Where(m => m.ProductoId == productoId && m.BodegaId == bodegaId)
                .OrderBy(m => m.Id))
            .ToListAsync(ct);

    private static IQueryable<FilaMovimiento> Proyectar(IQueryable<Movimiento> consulta) =>
        consulta.Select(m => new FilaMovimiento(
            m.Id, m.Fecha, m.Tipo, m.ProductoId, m.Producto!.Sku, m.Producto.Nombre,
            m.BodegaId, m.Bodega!.Nombre, m.Cantidad, m.CostoUnitario, m.SaldoCantidad,
            m.SaldoCostoPromedio, m.SaldoValor, m.Referencia, m.Usuario));
}

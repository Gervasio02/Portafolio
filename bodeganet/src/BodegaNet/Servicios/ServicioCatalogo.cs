using BodegaNet.Datos;
using BodegaNet.Dominio;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Servicios;

public sealed record CambioProducto(string? Sku, string? Nombre, string? Unidad, int StockMinimo, bool Activo = true);

public sealed record CambioBodega(string? Codigo, string? Nombre, string? Comuna, bool Activa = true);

/// <summary>Alta y edición de productos y bodegas. La usan las páginas y la API, con las mismas reglas.</summary>
public sealed class ServicioCatalogo(BodegaDbContext db, RegistroActividad actividad)
{
    public async Task<Producto> GuardarProductoAsync(int? id, CambioProducto datos, CancellationToken ct = default)
    {
        foreach (var (campo, mensajes) in ValidacionProducto.Validar(datos.Sku, datos.Nombre, datos.Unidad, datos.StockMinimo))
        {
            throw new ReglaCampoException(campo, mensajes[0]);
        }

        var sku = ValidacionProducto.NormalizarSku(datos.Sku);
        var nombre = datos.Nombre!.Trim();
        var unidad = datos.Unidad!.Trim();
        if (await db.Productos.AnyAsync(p => p.Sku == sku && p.Id != id, ct))
        {
            throw SkuRepetido(sku);
        }

        Producto producto;
        if (id is null)
        {
            producto = new Producto { Sku = sku, Nombre = nombre, Unidad = unidad, StockMinimo = datos.StockMinimo };
            db.Productos.Add(producto);
            actividad.Anotar(CategoriaActividad.Producto, $"Creó {sku} {nombre}, mínimo {Formato.Numero(datos.StockMinimo)} ({unidad}).");
        }
        else
        {
            producto = await db.Productos.SingleOrDefaultAsync(p => p.Id == id, ct)
                ?? throw new NoEncontradoException("El producto no existe.");
            if (producto.Unidad != unidad && await db.Movimientos.AnyAsync(m => m.ProductoId == id, ct))
            {
                throw new ReglaCampoException("Unidad",
                    $"Ya hay movimientos en «{producto.Unidad}». Cambiar la unidad alteraría el historial: crea otro producto.");
            }

            if (producto.Activo && !datos.Activo)
            {
                var stock = await db.Existencias.Where(e => e.ProductoId == id).SumAsync(e => (long)e.Cantidad, ct);
                if (stock > 0)
                {
                    throw new ReglaCampoException("Activo",
                        $"Quedan {Formato.Numero(stock)} ({producto.Unidad}) en bodega. Entrégalas o corrige el conteo antes de desactivar.");
                }
            }

            var cambios = Cambios(
                ("SKU", producto.Sku, sku),
                ("nombre", producto.Nombre, nombre),
                ("unidad", producto.Unidad, unidad),
                ("mínimo", Formato.Numero(producto.StockMinimo), Formato.Numero(datos.StockMinimo)),
                ("estado", producto.Activo ? "activo" : "inactivo", datos.Activo ? "activo" : "inactivo"));
            if (cambios is not null)
            {
                actividad.Anotar(CategoriaActividad.Producto, $"Editó {producto.Sku}: {cambios}.");
            }

            producto.Sku = sku;
            producto.Nombre = nombre;
            producto.Unidad = unidad;
            producto.StockMinimo = datos.StockMinimo;
            producto.Activo = datos.Activo;
        }

        // Si otra persona creó el mismo SKU en este instante, el índice único lo rechaza.
        await GuardarAsync(() => SkuRepetido(sku), ct);
        return producto;
    }

    public async Task<Bodega> GuardarBodegaAsync(int? id, CambioBodega datos, CancellationToken ct = default)
    {
        var codigo = (datos.Codigo ?? "").Trim().ToUpperInvariant();
        var nombre = (datos.Nombre ?? "").Trim();
        var comuna = (datos.Comuna ?? "").Trim();
        if (codigo.Length is < 2 or > 12 || !codigo.All(c => char.IsAsciiLetterOrDigit(c) || c == '-'))
        {
            throw new ReglaCampoException("Codigo", "Usa de 2 a 12 letras, números o guiones.");
        }

        if (nombre.Length is 0 or > 80)
        {
            throw new ReglaCampoException("Nombre", "El nombre es obligatorio y admite hasta 80 caracteres.");
        }

        if (comuna.Length is 0 or > 60)
        {
            throw new ReglaCampoException("Comuna", "La comuna es obligatoria y admite hasta 60 caracteres.");
        }

        if (await db.Bodegas.AnyAsync(b => b.Codigo == codigo && b.Id != id, ct))
        {
            throw CodigoRepetido(codigo);
        }

        Bodega bodega;
        if (id is null)
        {
            bodega = new Bodega { Codigo = codigo, Nombre = nombre, Comuna = comuna };
            db.Bodegas.Add(bodega);
            actividad.Anotar(CategoriaActividad.Bodega, $"Creó la bodega {codigo} {nombre}, en {comuna}.");
        }
        else
        {
            bodega = await db.Bodegas.SingleOrDefaultAsync(b => b.Id == id, ct)
                ?? throw new NoEncontradoException("La bodega no existe.");
            if (bodega.Activa && !datos.Activa)
            {
                var stock = await db.Existencias.Where(e => e.BodegaId == id).SumAsync(e => (long)e.Cantidad, ct);
                if (stock > 0)
                {
                    throw new ReglaCampoException("Activa",
                        $"Todavía guarda {Formato.Numero(stock)} unidades. Muévelas a otra bodega antes de cerrarla.");
                }
            }

            var cambios = Cambios(
                ("código", bodega.Codigo, codigo),
                ("nombre", bodega.Nombre, nombre),
                ("comuna", bodega.Comuna, comuna),
                ("estado", bodega.Activa ? "abierta" : "cerrada", datos.Activa ? "abierta" : "cerrada"));
            if (cambios is not null)
            {
                actividad.Anotar(CategoriaActividad.Bodega, $"Editó la bodega {bodega.Codigo}: {cambios}.");
            }

            bodega.Codigo = codigo;
            bodega.Nombre = nombre;
            bodega.Comuna = comuna;
            bodega.Activa = datos.Activa;
        }

        await GuardarAsync(() => CodigoRepetido(codigo), ct);
        return bodega;
    }

    /// <summary>Describe solo lo que cambió: «mínimo 20 → 35, nombre A → B».</summary>
    public static string? Cambios(params (string Campo, string Antes, string Despues)[] campos)
    {
        var distintos = campos.Where(c => c.Antes != c.Despues).Select(c => $"{c.Campo} {c.Antes} → {c.Despues}").ToList();
        return distintos.Count == 0 ? null : string.Join(", ", distintos);
    }

    private static ReglaCampoException SkuRepetido(string sku) => new("Sku", $"Ya existe un producto con SKU {sku}.");

    private static ReglaCampoException CodigoRepetido(string codigo) => new("Codigo", $"Ya existe una bodega con código {codigo}.");

    private async Task GuardarAsync(Func<Exception> repetido, CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ErroresBase.EsDuplicado(ex))
        {
            db.ChangeTracker.Clear();
            throw repetido();
        }
    }
}

public static class ErroresBase
{
    /// <summary>Reconoce la violación de un índice único en PostgreSQL y en SQLite.</summary>
    public static bool EsDuplicado(DbUpdateException ex) => ex.InnerException switch
    {
        Npgsql.PostgresException pg => pg.SqlState == Npgsql.PostgresErrorCodes.UniqueViolation,
        Microsoft.Data.Sqlite.SqliteException lite => lite.SqliteExtendedErrorCode == 2067,
        _ => false,
    };
}

public static class ValidacionProducto
{
    public static string NormalizarSku(string? sku) => (sku ?? "").Trim().ToUpperInvariant();

    public static Dictionary<string, string[]> Validar(string? sku, string? nombre, string? unidad, int stockMinimo)
    {
        var errores = new Dictionary<string, string[]>();
        var s = NormalizarSku(sku);
        if (s.Length is < 3 or > 32 || !s.All(c => char.IsAsciiLetterOrDigit(c) || c == '-'))
        {
            errores["Sku"] = ["El SKU debe tener entre 3 y 32 caracteres: letras, números o guiones."];
        }

        if (string.IsNullOrWhiteSpace(nombre) || nombre.Trim().Length > 120)
        {
            errores["Nombre"] = ["El nombre es obligatorio y admite hasta 120 caracteres."];
        }

        if (string.IsNullOrWhiteSpace(unidad) || unidad.Trim().Length > 16)
        {
            errores["Unidad"] = ["La unidad es obligatoria y admite hasta 16 caracteres (por ejemplo: un, caja, kg)."];
        }

        if (stockMinimo is < 0 or > ServicioInventario.CantidadMaxima)
        {
            errores["StockMinimo"] = ["El stock mínimo debe estar entre 0 y 1.000.000."];
        }

        return errores;
    }
}

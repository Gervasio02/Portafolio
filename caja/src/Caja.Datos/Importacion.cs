using System.Text.RegularExpressions;
using Caja.Dominio;

namespace Caja.Datos;

public sealed record FilaImportada(int Numero, DatosProducto Datos, bool TraeStock, long StockMil, bool EsNuevo);

public sealed record ErrorFila(int Numero, string Mensaje);

/// <summary>Lo que pasaría al importar. Se muestra antes de tocar nada.</summary>
public sealed record PlanImportacion(IReadOnlyList<FilaImportada> Filas, IReadOnlyList<ErrorFila> Errores)
{
    public int Nuevos => Filas.Count(f => f.EsNuevo);
    public int Actualizados => Filas.Count(f => !f.EsNuevo);
}

public sealed partial class ServicioImportacion(BaseDatos bd, ServicioCatalogo catalogo, ServicioRespaldos? respaldos)
{
    private static readonly string[] Titulos = ["Nombre", "Código de barras", "Categoría", "Se vende por", "Precio", "Costo", "Stock", "Stock mínimo", "Medida"];

    private static readonly Dictionary<string, int> Columnas = new()
    {
        ["nombre"] = 0, ["producto"] = 0, ["descripcion"] = 0, ["codigo de barras"] = 1, ["codigo"] = 1, ["categoria"] = 2, ["se vende por"] = 3,
        ["unidad"] = 3, ["precio"] = 4, ["precio de venta"] = 4, ["costo"] = 5, ["stock"] = 6, ["cantidad"] = 6, ["stock minimo"] = 7, ["minimo"] = 7, ["medida"] = 8,
    };

    public Hoja Exportar(Operador quien)
    {
        bd.Leer(cn => { Acceso.Exigir(cn, quien, Permiso.EditarProductos); return true; });
        return new Hoja("Productos", Titulos, [.. catalogo.Buscar(new FiltroProductos(Limite: int.MaxValue)).Where(p => !p.EsCombo).Select(p => (IReadOnlyList<object?>)
            [p.Nombre, p.CodigoBarras, p.Categoria, NombreUnidad(p.Unidad), p.Precio, p.Costo, p.ControlaStock ? Cantidad(p.StockMil) : null, Cantidad(p.MinimoMil), p.Medida])]);
    }

    public static Hoja Plantilla() => new("Productos", Titulos,
    [
        ["Arroz grado 2, 1 kg", "7800000000017", "Abarrotes", "Unidad", 1490L, 1100L, 24L, 6L, null],
        ["Tomate", null, "Verduras", "Kilo", 1290L, 800L, "12,5", 3L, null],
    ]);

    private static object Cantidad(long mil) => mil % Cantidades.Una == 0 ? mil / Cantidades.Una : (decimal)mil / Cantidades.Una;

    private static string NombreUnidad(Unidad u) => u.ToString();

    public PlanImportacion Preparar(string ruta)
    {
        var filas = Planillas.Leer(ruta);
        if (filas.Count < 2) throw new ReglaException("El archivo no tiene productos. La primera fila debe llevar los títulos: Nombre, Precio, Stock…");
        var posicion = new Dictionary<int, int>();
        for (var i = 0; i < filas[0].Length; i++)
            if (Columnas.TryGetValue(Textos.Normalizar(filas[0][i]), out var campo)) posicion.TryAdd(campo, i);
        if (!posicion.ContainsKey(0) || !posicion.ContainsKey(4))
            throw new ReglaException("Faltan los títulos «Nombre» y «Precio» en la primera fila. Descarga la planilla de ejemplo para ver cómo va.");

        var existentes = catalogo.Buscar(new FiltroProductos(Limite: int.MaxValue));
        var porCodigo = existentes.Where(p => p.CodigoBarras is not null).ToDictionary(p => p.CodigoBarras!);
        var porNombre = existentes.ToLookup(p => Textos.Normalizar(p.Nombre));
        var vistos = new HashSet<string>();
        var buenas = new List<FilaImportada>();
        var errores = new List<ErrorFila>();

        for (var n = 1; n < filas.Count; n++)
        {
            var fila = filas[n];
            string? Celda(int campo) => posicion.TryGetValue(campo, out var i) && i < fila.Length && fila[i].Length > 0 ? fila[i] : null;
            try
            {
                var nombre = Textos.Exigir(Celda(0), 80, "Falta el nombre.");
                var codigo = Celda(1);
                var medida = Celda(8);
                var actual = (codigo is not null ? porCodigo.GetValueOrDefault(codigo) : null) ?? BuscarPorNombre(porNombre[Textos.Normalizar(nombre)].ToList(), nombre, medida, codigo);
                var unidad = Celda(3) is null && actual is not null ? actual.Unidad : LeerUnidad(Celda(3));
                if (actual?.EsCombo == true) throw new ReglaException("Es un combo: cámbialo dentro de la app.");
                if (!vistos.Add(actual is null ? codigo ?? $"{Textos.Normalizar(nombre)}|{Textos.Normalizar(medida)}" : $"id:{actual.Id}")) throw new ReglaException("Está repetido en el archivo.");
                var datos = new DatosProducto
                {
                    Id = actual?.Id,
                    Nombre = nombre,
                    CodigoBarras = codigo ?? actual?.CodigoBarras,
                    Categoria = Celda(2) ?? actual?.Categoria,
                    Unidad = unidad,
                    Precio = Plata(Celda(4), "precio") ?? throw new ReglaException("Falta el precio."),
                    Costo = Plata(Celda(5), "costo"),
                    MinimoMil = Mil(Celda(7), "stock mínimo", unidad) ?? actual?.MinimoMil ?? 0,
                    Medida = medida ?? actual?.Medida,
                    Favorito = actual?.Favorito ?? false,
                    ControlaStock = actual?.ControlaStock ?? Celda(6) is not null,
                    Agregados = actual is { TieneAgregados: true } ? [.. catalogo.Agregados(actual.Id).Select(a => a.Id)] : [],
                };
                var stock = Mil(Celda(6), "stock", unidad);
                buenas.Add(new FilaImportada(n + 1, datos, stock is not null, stock ?? 0, actual is null));
            }
            catch (ReglaException ex) { errores.Add(new ErrorFila(n + 1, ex.Message)); }
        }
        return new PlanImportacion(buenas, errores);
    }

    private static long? Plata(string? texto, string campo) => texto is null ? null
        : Dinero.Leer(texto, out var pesos) ? pesos : throw new ReglaException($"No se entiende el {campo} «{Textos.Limpiar(texto, 20)}». Escribe solo pesos, sin decimales.");

    /// <summary>
    /// Sin código que coincida, manda el nombre junto con la medida. Si no alcanza para saber cuál es, se dice:
    /// adivinar cambiaría el precio de otro producto.
    /// </summary>
    private static Producto? BuscarPorNombre(List<Producto> iguales, string nombre, string? medida, string? codigo)
    {
        var candidatos = medida is null ? iguales : iguales.Where(p => Textos.Normalizar(p.Medida) == Textos.Normalizar(medida)).ToList();
        if (candidatos.Count == 0) return null;
        if (candidatos.Count > 1) throw new ReglaException($"Hay varios productos llamados «{nombre}». Agrega la medida o el código de barras.");
        if (codigo is not null && candidatos[0].CodigoBarras is { } otro)
            throw new ReglaException($"«{nombre}» ya existe con el código {otro}. Si es otro producto, cambia el nombre o la medida.");
        return candidatos[0];
    }

    private static long? Mil(string? texto, string campo, Unidad unidad)
    {
        if (texto is null) return null;
        if (MilesConPunto().IsMatch(texto))
            texto = unidad == Unidad.Unidad ? texto.Replace(".", "")
                : throw new ReglaException($"No está claro el {campo} «{texto}». Escríbelo sin punto de miles, como 1500, o con coma, como 1,5.");
        return Cantidades.Leer(texto, unidad, out var mil) ? mil
            : throw new ReglaException($"No se entiende el {campo} «{Textos.Limpiar(texto, 20)}».{(unidad == Unidad.Unidad ? " Se vende por unidad: usa números enteros." : "")}");
    }

    [GeneratedRegex(@"^\d{1,3}(\.\d{3})+$")]
    private static partial Regex MilesConPunto();

    private static Unidad LeerUnidad(string? texto) => Textos.Normalizar(texto) switch
    {
        "" or "unidad" or "un" or "u" or "c/u" => Unidad.Unidad,
        "kilo" or "kg" or "kilos" => Unidad.Kilo,
        "metro" or "m" or "mt" or "metros" => Unidad.Metro,
        "litro" or "l" or "lt" or "litros" => Unidad.Litro,
        _ => throw new ReglaException("«Se vende por» debe decir Unidad, Kilo, Metro o Litro."),
    };

    /// <summary>Guarda todo o nada, con un respaldo previo.</summary>
    public void Aplicar(Operador quien, PlanImportacion plan)
    {
        bd.Leer(cn => { Acceso.Exigir(cn, quien, Permiso.EditarProductos); return true; });
        if (plan.Filas.Count == 0) throw new ReglaException("No hay productos para importar.");
        respaldos?.Respaldar(MotivoRespaldo.AntesDeImportar);
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.EditarProductos);
            foreach (var fila in plan.Filas)
            {
                try
                {
                    var id = ServicioCatalogo.Guardar(cn, bd.Ahora, quien, fila.EsNuevo ? fila.Datos with { StockInicialMil = fila.StockMil } : fila.Datos, TipoMovimientoStock.Importacion);
                    if (fila.EsNuevo || !fila.TraeStock || !fila.Datos.ControlaStock) continue;
                    var actual = cn.Escalar<long>("SELECT stock_mil FROM productos WHERE id = $id", ("id", id));
                    LibroStock.Mover(cn, bd.Ahora, quien.UsuarioId, id, TipoMovimientoStock.Importacion, fila.StockMil - actual, cn.Escalar<long>("SELECT costo FROM productos WHERE id = $id", ("id", id)), "Importación de planilla");
                }
                catch (ReglaException ex) { throw new ReglaException($"Fila {fila.Numero}: {ex.Message} No se importó nada."); }
            }
            Acceso.Anotar(cn, bd.Ahora, quien, "Importación", $"Productos nuevos: {plan.Nuevos}. Actualizados: {plan.Actualizados}.");
        });
    }
}

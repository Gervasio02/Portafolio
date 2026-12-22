using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

public sealed record FiltroProductos(string? Texto = null, long? CategoriaId = null, bool SoloFavoritos = false, bool SoloBajoMinimo = false, int Limite = 120);

/// <summary>Datos que se editan de un producto. El stock no está: solo cambia por el libro de movimientos.</summary>
public sealed record DatosProducto
{
    public long? Id { get; init; }
    public string Nombre { get; init; } = "";
    public string? CodigoBarras { get; init; }
    public string? Categoria { get; init; }
    public Unidad Unidad { get; init; }
    public long Precio { get; init; }
    /// <summary>Vacío deja el costo que ya tenía: así se puede editar sin mostrarlo.</summary>
    public long? Costo { get; init; }
    public string? Medida { get; init; }
    public bool ControlaStock { get; init; } = true;
    public long MinimoMil { get; init; }
    public bool Favorito { get; init; }
    public long StockInicialMil { get; init; }
    public bool EsEjemplo { get; init; }
    public IReadOnlyList<ItemCombo> Combo { get; init; } = [];
    public IReadOnlyList<long> Agregados { get; init; } = [];
}

public sealed class ServicioCatalogo(BaseDatos bd)
{
    /// <summary>Colores para distinguir categorías. Todos pasan AA con el texto oscuro o blanco que llevan encima.</summary>
    public static readonly IReadOnlyList<string> Colores =
        ["#2F6DB5", "#BC5318", "#2E7D4F", "#8A4B9E", "#B5303C", "#0F7C85", "#8A6A00", "#5B6B7C"];

    private const string Seleccion = """
        SELECT p.*, c.nombre AS categoria, c.color AS color,
            EXISTS (SELECT 1 FROM fotos f WHERE f.producto_id = p.id) AS con_foto,
            EXISTS (SELECT 1 FROM producto_agregados pa JOIN agregados a ON a.id = pa.agregado_id AND a.activo = 1 WHERE pa.producto_id = p.id) AS con_agregados
        FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id
        """;

    internal static Producto LeerProducto(Fila f) => new()
    {
        Id = f.Largo("id"),
        Nombre = f.Texto("nombre"),
        CodigoBarras = f.TextoONulo("codigo_barras"),
        CategoriaId = f.LargoONulo("categoria_id"),
        Categoria = f.TextoONulo("categoria"),
        ColorCategoria = f.TextoONulo("color"),
        Unidad = f.Enumerado<Unidad>("unidad"),
        Precio = f.Largo("precio"),
        Costo = f.Largo("costo"),
        Medida = f.TextoONulo("medida"),
        ControlaStock = f.Si("controla_stock"),
        StockMil = f.Largo("stock_mil"),
        MinimoMil = f.Largo("minimo_mil"),
        Favorito = f.Si("favorito"),
        EsCombo = f.Si("es_combo"),
        TieneFoto = f.Si("con_foto"),
        TieneAgregados = f.Si("con_agregados"),
        Activo = f.Si("activo"),
    };

    public IReadOnlyList<Producto> Buscar(FiltroProductos filtro) => bd.Leer(cn =>
    {
        var palabras = Textos.Normalizar(filtro.Texto).Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(6).ToArray();
        var condiciones = string.Concat(palabras.Select((_, i) => $" AND p.busqueda LIKE $w{i} ESCAPE '\\'"));
        var valores = palabras.Select((p, i) => ($"w{i}", (object?)$"%{Escapar(p)}%")).ToList();
        valores.Add(("cat", filtro.CategoriaId));
        valores.Add(("n", filtro.Limite));
        valores.Add(("inicio", palabras.Length > 0 ? Escapar(palabras[0]) + "%" : "%"));
        return cn.Consultar($"""
            {Seleccion}
            WHERE p.activo = 1 {condiciones}
              AND ($cat IS NULL OR p.categoria_id = $cat)
              {(filtro.SoloFavoritos ? "AND p.favorito = 1" : "")}
              {(filtro.SoloBajoMinimo ? "AND p.controla_stock = 1 AND p.stock_mil <= p.minimo_mil" : "")}
            ORDER BY (p.busqueda LIKE $inicio ESCAPE '\') DESC, p.favorito DESC, p.nombre LIMIT $n
            """, LeerProducto, [.. valores]);
    });

    internal static string Escapar(string texto) => texto.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    public Producto? PorCodigo(string codigo) => bd.Leer(cn =>
        cn.Uno($"{Seleccion} WHERE p.activo = 1 AND p.codigo_barras = $c", LeerProducto, ("c", codigo.Trim())));

    public Producto? PorId(long id) => bd.Leer(cn => cn.Uno($"{Seleccion} WHERE p.id = $id", LeerProducto, ("id", id)));

    public int Contar() => bd.Leer(cn => cn.Escalar<int>("SELECT count(*) FROM productos WHERE activo = 1"));

    public IReadOnlyList<Categoria> Categorias() => bd.Leer(cn => cn.Consultar(
        "SELECT c.* FROM categorias c WHERE EXISTS (SELECT 1 FROM productos p WHERE p.categoria_id = c.id AND p.activo = 1) ORDER BY c.orden, c.nombre",
        f => new Categoria(f.Largo("id"), f.Texto("nombre"), f.Texto("color"), f.Entero("orden"))));

    public void CambiarColor(Operador quien, long categoriaId, string color) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        if (!Colores.Contains(color)) throw new ReglaException("Elige uno de los colores de la lista.");
        cn.Ejecutar("UPDATE categorias SET color = $c WHERE id = $id", ("c", color), ("id", categoriaId));
    });

    public long Guardar(Operador quien, DatosProducto datos) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        return Guardar(cn, bd.Ahora, quien, datos);
    });

    internal static long Guardar(SqliteConnection cn, DateTime ahora, Operador quien, DatosProducto d, TipoMovimientoStock tipoInicial = TipoMovimientoStock.Inicial)
    {
        var nombre = Textos.Exigir(d.Nombre, 80, "Escribe el nombre del producto.");
        var codigo = Textos.Limpiar(d.CodigoBarras, 40);
        var medida = Textos.Limpiar(d.Medida, 40);
        if (d.Precio is < 0 or > Dinero.Maximo) throw new ReglaException($"Revisa el precio de «{nombre}».");
        if (d.Costo is < 0 or > Dinero.Maximo) throw new ReglaException($"Revisa el costo de «{nombre}».");
        if (d.MinimoMil is < 0 or > Cantidades.Maxima || Math.Abs(d.StockInicialMil) > Cantidades.Maxima)
            throw new ReglaException($"Revisa las cantidades de «{nombre}».");
        if (codigo.Length > 0 && cn.Uno("SELECT nombre FROM productos WHERE codigo_barras = $c AND activo = 1 AND id IS NOT $id",
                f => f.Texto("nombre"), ("c", codigo), ("id", d.Id)) is { } otro)
            throw new ReglaException($"El código {codigo} ya lo tiene «{otro}».");

        var valores = new (string, object?)[]
        {
            ("n", nombre), ("b", Textos.Normalizar($"{nombre} {medida} {codigo}")), ("cod", codigo.Length == 0 ? null : codigo),
            ("cat", CategoriaPara(cn, d.Categoria)), ("un", d.Unidad), ("precio", d.Precio), ("costo", d.Costo),
            ("med", medida.Length == 0 ? null : medida), ("cs", d.ControlaStock && d.Combo.Count == 0), ("min", d.MinimoMil),
            ("fav", d.Favorito), ("combo", d.Combo.Count > 0), ("ej", d.EsEjemplo), ("id", d.Id),
        };
        long id;
        if (d.Id is { } existente)
        {
            id = existente;
            var antes = cn.Consultar("SELECT precio, unidad, stock_mil FROM productos WHERE id = $id AND activo = 1",
                    f => (Precio: f.Largo("precio"), Unidad: f.Enumerado<Unidad>("unidad"), Stock: f.Largo("stock_mil")), ("id", id))
                .Cast<(long Precio, Unidad Unidad, long Stock)?>().FirstOrDefault() ?? throw new ReglaException("Ese producto ya no existe.");
            cn.Ejecutar("""
                UPDATE productos SET nombre = $n, busqueda = $b, codigo_barras = $cod, categoria_id = $cat, unidad = $un, precio = $precio,
                    costo = coalesce($costo, costo), medida = $med, controla_stock = $cs, minimo_mil = $min, favorito = $fav, es_combo = $combo, es_ejemplo = $ej
                WHERE id = $id
                """, valores);
            if (antes.Precio != d.Precio)
                Acceso.Anotar(cn, ahora, quien, "Cambio de precio", $"{nombre}: de {Dinero.Formato(antes.Precio)} a {Dinero.Formato(d.Precio)}");
        }
        else
        {
            id = cn.Insertar("""
                INSERT INTO productos (nombre, busqueda, codigo_barras, categoria_id, unidad, precio, costo, medida, controla_stock, minimo_mil, favorito, es_combo, es_ejemplo)
                VALUES ($n, $b, $cod, $cat, $un, $precio, coalesce($costo, 0), $med, $cs, $min, $fav, $combo, $ej)
                """, valores);
            if (d.ControlaStock && d.Combo.Count == 0)
                LibroStock.Mover(cn, ahora, quien.UsuarioId, id, tipoInicial, d.StockInicialMil, d.Costo ?? 0, "Stock inicial");
        }

        cn.Ejecutar("DELETE FROM combo_items WHERE combo_id = $id", ("id", id));
        foreach (var item in d.Combo)
        {
            if (item.ProductoId == id || cn.Escalar<long>("SELECT es_combo FROM productos WHERE id = $p", ("p", item.ProductoId)) != 0)
                throw new ReglaException("Un combo no puede llevar otro combo adentro.");
            cn.Ejecutar("INSERT INTO combo_items VALUES ($c, $p, $q)", ("c", id), ("p", item.ProductoId), ("q", item.CantidadMil));
        }
        if (d.Combo.Count > 0 && cn.Escalar<long>("SELECT count(*) FROM combo_items WHERE producto_id = $id", ("id", id)) > 0)
            throw new ReglaException("Este producto ya es parte de otro combo, así que no puede ser un combo.");
        cn.Ejecutar("DELETE FROM producto_agregados WHERE producto_id = $id", ("id", id));
        foreach (var agregado in d.Agregados.Distinct())
            cn.Ejecutar("INSERT INTO producto_agregados VALUES ($p, $a)", ("p", id), ("a", agregado));
        return id;
    }

    private static long? CategoriaPara(SqliteConnection cn, string? nombre)
    {
        nombre = Textos.Limpiar(nombre, 40);
        if (nombre.Length == 0) return null;
        foreach (var c in cn.Consultar("SELECT id, nombre FROM categorias", f => (Id: f.Largo("id"), Nombre: f.Texto("nombre"))))
            if (Textos.Normalizar(c.Nombre) == Textos.Normalizar(nombre)) return c.Id;
        var cuantas = cn.Escalar<int>("SELECT count(*) FROM categorias");
        return cn.Insertar("INSERT INTO categorias (nombre, color, orden) VALUES ($n, $c, $o)",
            ("n", nombre), ("c", Colores[cuantas % Colores.Count]), ("o", cuantas));
    }

    public void MarcarFavorito(Operador quien, long id, bool favorito) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        cn.Ejecutar("UPDATE productos SET favorito = $f WHERE id = $id", ("f", favorito), ("id", id));
    });

    /// <summary>Si ya se vendió, se esconde para no romper el historial; si nunca se usó, se borra de verdad.</summary>
    public void Quitar(Operador quien, long id) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        if (cn.Uno("SELECT p.nombre FROM combo_items c JOIN productos p ON p.id = c.combo_id AND p.activo = 1 WHERE c.producto_id = $id LIMIT 1", f => f.Texto("nombre"), ("id", id)) is { } combo)
            throw new ReglaException($"Este producto es parte de «{combo}». Sácalo primero de ese combo.");
        var nombre = cn.Escalar<string>("SELECT nombre FROM productos WHERE id = $id", ("id", id));
        Quitar(cn, id);
        Acceso.Anotar(cn, bd.Ahora, quien, "Producto quitado", nombre ?? "");
    });

    private static void Quitar(SqliteConnection cn, long id)
    {
        var usado = cn.Escalar<long>("""
            SELECT EXISTS (SELECT 1 FROM venta_lineas WHERE producto_id = $id)
                OR EXISTS (SELECT 1 FROM movimientos_stock WHERE producto_id = $id)
                OR EXISTS (SELECT 1 FROM compra_lineas WHERE producto_id = $id)
                OR EXISTS (SELECT 1 FROM combo_items WHERE producto_id = $id)
            """, ("id", id)) != 0;
        cn.Ejecutar(usado
            ? "UPDATE productos SET activo = 0, favorito = 0 WHERE id = $id"
            : "DELETE FROM productos WHERE id = $id", ("id", id));
    }

    public int ContarEjemplos() => bd.Leer(cn => cn.Escalar<int>("SELECT count(*) FROM productos WHERE es_ejemplo = 1 AND activo = 1"));

    public void QuitarEjemplos(Operador quien) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        // Los combos van primero para que sus ingredientes queden libres.
        foreach (var id in cn.Consultar("SELECT id FROM productos WHERE es_ejemplo = 1 AND activo = 1 ORDER BY es_combo DESC", f => f.Largo("id")))
            Quitar(cn, id);
        Acceso.Anotar(cn, bd.Ahora, quien, "Producto quitado", "Todos los productos de ejemplo");
    });

    public byte[]? Foto(long productoId) => bd.Leer(cn =>
        cn.Uno("SELECT jpeg FROM fotos WHERE producto_id = $p", f => f.Bytes("jpeg"), ("p", productoId)));

    /// <summary>La foto llega ya reducida por la pantalla; va dentro de la base para que entre en los respaldos.</summary>
    public void GuardarFoto(Operador quien, long productoId, byte[]? jpeg) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        if (jpeg is null) cn.Ejecutar("DELETE FROM fotos WHERE producto_id = $p", ("p", productoId));
        else if (jpeg.Length > 300_000) throw new ReglaException("La foto es muy pesada. Prueba con otra.");
        else cn.Ejecutar("INSERT OR REPLACE INTO fotos VALUES ($p, $j)", ("p", productoId), ("j", jpeg));
    });

    public IReadOnlyList<Agregado> Agregados(long? productoId = null) => bd.Leer(cn => cn.Consultar("""
        SELECT a.* FROM agregados a WHERE a.activo = 1
          AND ($p IS NULL OR EXISTS (SELECT 1 FROM producto_agregados pa WHERE pa.agregado_id = a.id AND pa.producto_id = $p))
        ORDER BY a.nombre
        """, f => new Agregado(f.Largo("id"), f.Texto("nombre"), f.Largo("precio")), ("p", productoId)));

    public long GuardarAgregado(Operador quien, long? id, string nombre, long precio) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        nombre = Textos.Exigir(nombre, 40, "Escribe el nombre del agregado.");
        if (precio is < 0 or > Dinero.Maximo) throw new ReglaException("Revisa el precio del agregado.");
        if (id is null) return cn.Insertar("INSERT INTO agregados (nombre, precio) VALUES ($n, $p)", ("n", nombre), ("p", precio));
        cn.Ejecutar("UPDATE agregados SET nombre = $n, precio = $p WHERE id = $id", ("n", nombre), ("p", precio), ("id", id));
        return id.Value;
    });

    public void QuitarAgregado(Operador quien, long id) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.EditarProductos);
        cn.Ejecutar("UPDATE agregados SET activo = 0 WHERE id = $id", ("id", id));
    });

    public IReadOnlyList<ItemCombo> Combo(long productoId) => bd.Leer(cn => cn.Consultar(
        "SELECT c.producto_id, p.nombre, c.cantidad_mil FROM combo_items c JOIN productos p ON p.id = c.producto_id WHERE c.combo_id = $id ORDER BY p.nombre",
        f => new ItemCombo(f.Largo("producto_id"), f.Texto("nombre"), f.Largo("cantidad_mil")), ("id", productoId)));
}

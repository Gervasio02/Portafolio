using System.IO.Compression;
using Caja.Datos;
using Caja.Dominio;
using static Caja.Pruebas.NegocioDePrueba;

namespace Caja.Pruebas;

public sealed class InventarioPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    private string Archivo(string nombre) => Path.Combine(_n.Carpeta.Raiz, nombre);
    public void Dispose() => _n.Dispose();

    [Fact]
    public void Comprar_suma_stock_costo_y_vencimiento_una_sola_vez()
    {
        var p = _n.Producto(stock: 2, costo: 800);
        for (var i = 0; i < 2; i++)
            _n.N.Inventario.Comprar(_n.Dueno, "compra", "Distribuidora", "F-1", [new(p.Id, 10_000, 900, new DateOnly(2026, 12, 30))]);
        Assert.Equal((12_000, 900), (_n.Stock(p), _n.N.Catalogo.PorId(p.Id)!.Costo));
        Assert.Equal(10_000, Assert.Single(_n.N.Inventario.Vencimientos(15)).RestanteMil);
        Assert.Empty(_n.N.Inventario.Vencimientos(5));
        Assert.Throws<FaltaPermisoException>(() => _n.N.Inventario.Comprar(_n.Cajero, "otra", null, null, [new(p.Id, 1000, 0, null)]));
    }

    [Fact]
    public void Sale_primero_lo_que_vence_antes_y_la_devolucion_vuelve_a_su_lote()
    {
        var t = _n.AbrirCaja();
        var p = _n.Producto("Leche", 1000, stock: 0);
        _n.N.Inventario.Comprar(_n.Dueno, "a", null, null, [new(p.Id, 5000, 800, new DateOnly(2027, 1, 20))]);
        _n.N.Inventario.Comprar(_n.Dueno, "b", null, null, [new(p.Id, 3000, 800, new DateOnly(2026, 12, 28))]);
        long[] Restos() => [.. _n.N.Inventario.Vencimientos(90).Select(v => v.RestanteMil)];
        var v = _n.Vender(t, Con(Linea(p, 4000)));
        Assert.Equal([4000], Restos());
        _n.N.Ventas.Devolver(_n.Dueno, "d", v.Id, t.Id, "x", true);
        Assert.Equal([3000, 5000], Restos());
        _n.N.Inventario.Merma(_n.Dueno, p.Id, 2000, "caja rota", _n.N.Inventario.Vencimientos(90)[1].LoteId);
        Assert.Equal([3000, 3000], Restos());
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Ajustar_deja_motivo_y_diferencia()
    {
        var p = _n.Producto(stock: 10);
        Assert.Throws<ReglaException>(() => _n.N.Inventario.Ajustar(_n.Dueno, p.Id, 7000, ""));
        Assert.Throws<FaltaPermisoException>(() => _n.N.Inventario.Ajustar(_n.Cajero, p.Id, 7000, "conteo"));
        _n.N.Inventario.Ajustar(_n.Dueno, p.Id, 7000, "conteo");
        var m = _n.N.Inventario.Movimientos(p.Id)[0];
        Assert.Equal((-3000, 7000, "conteo"), (m.CantidadMil, m.SaldoMil, m.Motivo));
    }

    [Fact]
    public void El_codigo_de_barras_no_se_repite_y_se_puede_reusar_al_quitar()
    {
        var id = _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "A", Precio = 1, CodigoBarras = "780" });
        var error = Assert.Throws<ReglaException>(() => _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "B", Precio = 1, CodigoBarras = "780" }));
        Assert.Contains("«A»", error.Message);
        _n.N.Catalogo.Quitar(_n.Dueno, id);
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "B", Precio = 1, CodigoBarras = "780" });
        Assert.Equal("B", _n.N.Catalogo.PorCodigo(" 780 ")!.Nombre);
    }

    [Fact]
    public void Busca_por_medida_sin_tildes_ni_comillas()
    {
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "Codo PVC", Precio = 490, Medida = "1/2\"" });
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "Codo PVC", Precio = 690, Medida = "3/4\"" });
        Assert.Equal(690, Assert.Single(_n.N.Catalogo.Buscar(new("codo 3/4"))).Precio);
        Assert.Empty(_n.N.Catalogo.Buscar(new("%")));
    }

    [Fact]
    public void Un_producto_vendido_se_esconde_y_uno_sin_uso_se_borra()
    {
        var usado = _n.Producto("Usado");
        var v = _n.Vender(_n.AbrirCaja(), Con(Linea(usado)));
        var limpio = _n.Producto("Limpio", stock: 0);
        _n.N.Catalogo.Quitar(_n.Dueno, usado.Id);
        _n.N.Catalogo.Quitar(_n.Dueno, limpio.Id);
        Assert.Null(_n.N.Catalogo.PorId(limpio.Id));
        Assert.False(_n.N.Catalogo.PorId(usado.Id)!.Activo);
        Assert.Equal("Usado", _n.N.Ventas.Detalle(v.Id).Lineas[0].Descripcion);
    }

    [Theory]
    [InlineData("productos.csv")]
    [InlineData("productos.xlsx")]
    public void Exportar_e_importar_conserva_los_datos(string nombre)
    {
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "Ñandú; \"especial\"", Precio = 12_990, Costo = 8000, CodigoBarras = "7800000000017", Categoria = "Aves", StockInicialMil = 5000, MinimoMil = 1000 });
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "=1+1", Precio = 100, Unidad = Unidad.Kilo, StockInicialMil = 1250, Medida = "+3" });
        Planillas.Guardar(Archivo(nombre), _n.N.Importacion.Exportar(_n.Dueno));
        using var otro = new NegocioDePrueba();
        var plan = otro.N.Importacion.Preparar(Archivo(nombre));
        Assert.Empty(plan.Errores);
        otro.N.Importacion.Aplicar(otro.Dueno, plan);
        var a = otro.N.Catalogo.PorCodigo("7800000000017")!;
        Assert.Equal(("Ñandú; \"especial\"", 12_990, 8000, "Aves", 5000, 1000), (a.Nombre, a.Precio, a.Costo, a.Categoria, a.StockMil, a.MinimoMil));
        var b = otro.N.Catalogo.Buscar(new("1+1"))[0];
        Assert.Equal(("=1+1", Unidad.Kilo, 1250, "+3"), (b.Nombre, b.Unidad, b.StockMil, b.Medida));
        otro.ExigirCuadratura();
    }

    [Fact]
    public void El_csv_no_deja_formulas_para_excel()
    {
        var csv = Planillas.ACsv(new Hoja("x", ["a"], [["=CMD()"], ["-2"], [-2L]]));
        Assert.Equal("a\r\n'=CMD()\r\n'-2\r\n-2\r\n", csv);
    }

    [Fact]
    public void Importar_avisa_los_errores_por_fila_y_actualiza_por_codigo()
    {
        var p = _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "Arroz", Precio = 1000, CodigoBarras = "111", StockInicialMil = 5000, Favorito = true });
        File.WriteAllText(Archivo("p.csv"), "Nombre,Código,Precio,Stock\nArroz nuevo,111,1200,8\nMalo,222,\"12,5\",1\n,333,100,1\nFideos,444,890,3\nFideos,444,890,3\n");
        var plan = _n.N.Importacion.Preparar(Archivo("p.csv"));
        Assert.Equal((1, 1, 3), (plan.Nuevos, plan.Actualizados, plan.Errores.Count));
        Assert.Equal([3, 4, 6], plan.Errores.Select(e => e.Numero));
        Assert.Throws<FaltaPermisoException>(() => _n.N.Importacion.Aplicar(_n.Cajero, plan));
        _n.N.Importacion.Aplicar(_n.Dueno, plan);
        var arroz = _n.N.Catalogo.PorId(p)!;
        Assert.Equal(("Arroz nuevo", 1200, 8000, true), (arroz.Nombre, arroz.Precio, arroz.StockMil, arroz.Favorito));
        Assert.Contains(_n.N.Respaldos.Listar(), r => r.Motivo == MotivoRespaldo.AntesDeImportar);
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Importar_no_confunde_productos_del_mismo_nombre()
    {
        foreach (var (medida, precio) in new[] { ("2 1/2\"", 2000L), ("4\"", 3000L) })
            _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "Clavo corriente", Medida = medida, Precio = precio, Costo = 500, Unidad = Unidad.Kilo });
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "Martillo", Precio = 9000, CodigoBarras = "111" });
        File.WriteAllText(Archivo("f.csv"), "Nombre;Medida;Código;Precio\nClavo corriente;\"4\"\"\";;3500\nClavo corriente;;;1\nClavo corriente;6\"\"\";;4000\nMartillo;;222;1\n");
        var plan = _n.N.Importacion.Preparar(Archivo("f.csv"));
        Assert.Equal([3, 5], plan.Errores.Select(e => e.Numero));
        _n.N.Importacion.Aplicar(_n.Dueno, plan);
        Assert.Equal([2000, 3500, 4000], _n.N.Catalogo.Buscar(new("clavo")).Select(p => p.Precio).Order());
        Assert.Equal(500, _n.N.Catalogo.Buscar(new("clavo")).Single(p => p.Precio == 3500).Costo); // sin columna de costo, no se toca
    }

    [Fact]
    public void Importar_no_adivina_si_el_punto_es_de_miles()
    {
        File.WriteAllText(Archivo("m.csv"), "Nombre;Se vende por;Precio;Stock\nTornillo;Unidad;10;1.500\nHarina;Kilo;900;1.500\nAzúcar;Kilo;900;1,5\nPala;Unidad;900;2,5\n");
        var plan = _n.N.Importacion.Preparar(Archivo("m.csv"));
        Assert.Equal([3, 5], plan.Errores.Select(e => e.Numero));
        Assert.Equal([1_500_000, 1500], plan.Filas.Select(f => f.StockMil));
    }

    [Fact]
    public void Lee_un_excel_con_textos_compartidos_y_codigos_en_notacion_cientifica()
    {
        using (var zip = ZipFile.Open(Archivo("e.xlsx"), ZipArchiveMode.Create))
        {
            void Parte(string n, string x) { using var w = new StreamWriter(zip.CreateEntry(n).Open()); w.Write(x); }
            Parte("xl/sharedStrings.xml", "<sst xmlns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'><si><t>Nombre</t></si><si><t>Precio</t></si><si><t>Código</t></si><si><r><t>Té </t></r><r><t>negro</t></r></si></sst>");
            Parte("xl/worksheets/sheet1.xml", "<worksheet xmlns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'><sheetData><row r='1'><c r='A1' t='s'><v>0</v></c><c r='B1' t='s'><v>1</v></c><c r='D1' t='s'><v>2</v></c></row><row r='2'><c r='A2' t='s'><v>3</v></c><c r='B2'><v>2590</v></c><c r='D2'><v>7.800000000017E+12</v></c></row></sheetData></worksheet>");
        }
        var fila = Assert.Single(_n.N.Importacion.Preparar(Archivo("e.xlsx")).Filas).Datos;
        Assert.Equal(("Té negro", 2590, "7800000000017"), (fila.Nombre, fila.Precio, fila.CodigoBarras));
    }

    [Fact]
    public void Un_archivo_que_no_es_excel_da_un_error_entendible()
    {
        File.WriteAllText(Archivo("falso.xlsx"), "hola");
        Assert.Contains("guárdalo de nuevo", Assert.Throws<ReglaException>(() => _n.N.Importacion.Preparar(Archivo("falso.xlsx"))).Message);
    }

    [Fact]
    public void Los_ejemplos_de_cada_rubro_se_cargan_y_se_borran()
    {
        foreach (var rubro in Enum.GetValues<Rubro>())
        {
            using var n = new NegocioDePrueba();
            Semillas.Sembrar(n.N, n.Dueno, rubro);
            Assert.True(n.N.Catalogo.Contar() >= 6);
            n.ExigirCuadratura();
            n.N.Catalogo.QuitarEjemplos(n.Dueno);
            Assert.Equal(0, n.N.Catalogo.Contar());
        }
    }
}

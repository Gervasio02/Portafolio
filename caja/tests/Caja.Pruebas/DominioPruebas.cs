using Caja.Dominio;

namespace Caja.Pruebas;

public class DineroPruebas
{
    [Theory]
    [InlineData(0, "$0")]
    [InlineData(990, "$990")]
    [InlineData(1234567, "$1.234.567")]
    [InlineData(-5000, "-$5.000")]
    public void Muestra_pesos_a_la_chilena(long pesos, string texto) => Assert.Equal(texto, Dinero.Formato(pesos));

    [Theory]
    [InlineData("12.990", 12990)]
    [InlineData("$ 12990", 12990)]
    [InlineData("1.234.567", 1234567)]
    public void Lee_montos(string texto, long esperado)
    {
        Assert.True(Dinero.Leer(texto, out var pesos));
        Assert.Equal(esperado, pesos);
    }

    [Theory]
    [InlineData("")]
    [InlineData("12,5")]
    [InlineData("1.5")]
    [InlineData("-100")]
    [InlineData("abc")]
    [InlineData("99999999999999999999")]
    [InlineData("1.0000")]
    public void Rechaza_lo_que_no_son_pesos_enteros(string texto) => Assert.False(Dinero.Leer(texto, out _));

    // Ley 20.956: 1 a 5 hacia abajo, 6 a 9 hacia arriba.
    [Theory]
    [InlineData(1490, 1490)]
    [InlineData(1491, 1490)]
    [InlineData(1495, 1490)]
    [InlineData(1496, 1500)]
    [InlineData(1499, 1500)]
    [InlineData(5, 0)]
    [InlineData(6, 10)]
    [InlineData(0, 0)]
    public void Redondea_efectivo(long total, long aPagar) => Assert.Equal(aPagar, Redondeo.Efectivo(total));

    [Theory]
    [InlineData(1190, 1000, 190)]
    [InlineData(1000, 840, 160)]
    [InlineData(1, 1, 0)]
    [InlineData(0, 0, 0)]
    public void Desglosa_iva(long total, long neto, long iva) => Assert.Equal((neto, iva), Iva.Desglosar(total));

    [Fact]
    public void Neto_mas_iva_siempre_da_el_total()
    {
        for (long t = 0; t < 20_000; t++)
        {
            var (neto, iva) = Iva.Desglosar(t);
            Assert.Equal(t, neto + iva);
            Assert.True(Math.Abs(iva * 100 - neto * 19) <= 60);
        }
    }

    [Theory]
    [InlineData(3990, 1250, 4988)] // 4987,5 sube
    [InlineData(3990, 350, 1397)]
    [InlineData(990, 1000, 990)]
    [InlineData(1, 499, 0)]
    public void Precio_por_kilo_sin_decimales_perdidos(long precio, long mil, long importe) => Assert.Equal(importe, Cantidades.Importe(precio, mil));

    [Theory]
    [InlineData("1,250", Unidad.Kilo, 1250)]
    [InlineData("1.25", Unidad.Kilo, 1250)]
    [InlineData(",5", Unidad.Metro, 500)]
    [InlineData("3", Unidad.Unidad, 3000)]
    public void Lee_cantidades(string texto, Unidad unidad, long mil)
    {
        Assert.True(Cantidades.Leer(texto, unidad, out var leida));
        Assert.Equal(mil, leida);
    }

    [Theory]
    [InlineData("1,5", Unidad.Unidad)]
    [InlineData("1,2345", Unidad.Kilo)]
    [InlineData("1.000,5", Unidad.Kilo)]
    [InlineData(",", Unidad.Kilo)]
    [InlineData("-1", Unidad.Kilo)]
    public void Rechaza_cantidades_dudosas(string texto, Unidad unidad) => Assert.False(Cantidades.Leer(texto, unidad, out _));

    [Fact]
    public void Dos_mil_pesos_de_pan() => Assert.Equal(913, Cantidades.PorDinero(2000, 2190));
}

public class CarritoPruebas
{
    private static LineaCarrito L(long precio, long mil = 1000, long? id = 1) => new() { ProductoId = id, PrecioBase = precio, CantidadMil = mil, Descripcion = "x" };

    [Fact]
    public void Junta_iguales_y_separa_los_que_llevan_agregados()
    {
        var c = new Carrito();
        c.Agregar(L(1000));
        c.Agregar(L(1000));
        c.Agregar(new LineaCarrito { ProductoId = 1, PrecioBase = 1000, Descripcion = "x", Agregados = [new(1, "Palta", 800)] });
        Assert.Equal(2, c.Lineas.Count);
        Assert.Equal(2000, c.Lineas[0].CantidadMil);
        Assert.Equal(3800, c.Total);
    }

    [Fact]
    public void El_descuento_general_se_reparte_exacto()
    {
        var azar = new Random(1);
        for (var i = 0; i < 500; i++)
        {
            var c = new Carrito { Descuento = new(TipoDescuento.Porcentaje, azar.Next(1, 100)) };
            for (var j = azar.Next(1, 8); j > 0; j--) c.Agregar(L(azar.Next(1, 20_000), azar.Next(1, 5000), j));
            var partes = c.RepartirDescuentoGeneral();
            Assert.Equal(c.DescuentoGeneral, partes.Sum());
            Assert.All(partes.Zip(c.Lineas), x => Assert.InRange(x.First, 0, x.Second.Total));
        }
    }

    [Fact]
    public void El_descuento_no_deja_totales_negativos()
    {
        var c = new Carrito { Descuento = new(TipoDescuento.Pesos, 99_999) };
        c.Agregar(L(1000));
        Assert.Equal(0, c.Total);
    }

    [Fact]
    public void Sobrevive_a_guardarse_como_texto()
    {
        var c = new Carrito { Descuento = new(TipoDescuento.Pesos, 100) };
        c.Agregar(new LineaCarrito { ProductoId = 3, Descripcion = "Pan ñandú", Unidad = Unidad.Kilo, CantidadMil = 750, PrecioBase = 2190, Agregados = [new(1, "Queso", 700)], Descuento = new(TipoDescuento.Porcentaje, 5) });
        var otro = Carrito.DesdeJson(c.AJson());
        Assert.Equal((c.Total, c.Lineas[0].Id, c.Lineas[0].Descripcion), (otro.Total, otro.Lineas[0].Id, otro.Lineas[0].Descripcion));
    }
}

public class CobroPruebas
{
    private static PagoIngresado E(long m) => new(MedioPago.Efectivo, m);
    private static PagoIngresado T(long m) => new(MedioPago.Tarjeta, m);

    [Fact]
    public void Efectivo_redondea_y_da_vuelto()
    {
        var r = Cobro.Calcular(4987, [E(10_000)]);
        Assert.True(r.Completo);
        Assert.Equal((4990, 5010, 3), (r.EfectivoAPagar, r.Vuelto, r.Ajuste));
    }

    [Fact]
    public void Tarjeta_paga_exacto_sin_redondeo()
    {
        var r = Cobro.Calcular(4987, [T(4987)]);
        Assert.Equal((0, 0, 4987), (r.Falta, r.Ajuste, r.Pagos[0].Monto));
    }

    [Fact]
    public void Mixto_redondea_solo_la_parte_en_efectivo()
    {
        var r = Cobro.Calcular(4987, [T(3000), E(2000)]);
        Assert.Equal((1990, 10, 3), (r.EfectivoAPagar, r.Vuelto, r.Ajuste));
        Assert.Equal(4987 + r.Ajuste, r.Pagos.Sum(p => p.Monto));
    }

    [Fact]
    public void Dice_cuanto_falta() => Assert.Equal(990, Cobro.Calcular(4987, [E(4000)]).Falta);

    [Fact]
    public void No_acepta_pagar_de_mas_con_tarjeta() => Assert.Throws<ReglaException>(() => Cobro.Calcular(1000, [T(1500)]));

    [Fact]
    public void No_acepta_efectivo_si_ya_esta_pagado() => Assert.Throws<ReglaException>(() => Cobro.Calcular(1000, [T(1000), E(500)]));

    [Fact]
    public void Sugiere_billetes_reales() => Assert.Equal([5000, 6000, 10_000, 20_000], Cobro.BilletesSugeridos(4990));

    [Fact]
    public void Devolver_de_a_poco_suma_lo_mismo_que_todo_junto()
    {
        long yaDevuelta = 0, suma = 0;
        for (var i = 0; i < 7; i++) { suma += Devolucion.Monto(9999, 7000, yaDevuelta, 1000); yaDevuelta += 1000; }
        Assert.Equal(9999, suma);
        Assert.Throws<ReglaException>(() => Devolucion.Monto(9999, 7000, yaDevuelta, 1000));
    }

    [Fact]
    public void La_deuda_mas_antigua_se_paga_primero()
    {
        var d = new DateTime(2026, 11, 1);
        Assert.Equal(d.AddDays(5), Fiado.DeudaMasAntigua([new(d, 1000), new(d.AddDays(5), 2000), new(d.AddDays(9), -1500)]));
        Assert.Null(Fiado.DeudaMasAntigua([new(d, 1000), new(d.AddDays(1), -1000)]));
    }
}

public class SeguridadPruebas
{
    [Theory]
    [InlineData("1111")]
    [InlineData("1234")]
    [InlineData("87654")]
    [InlineData("12")]
    [InlineData("123456789")]
    [InlineData("12a4")]
    public void Rechaza_pin_debil(string pin) => Assert.Throws<ReglaException>(() => Pin.Validar(pin));

    [Fact]
    public void El_mismo_pin_no_da_el_mismo_hash()
    {
        var a = ClaveGuardada.Crear("2580", 1000);
        var b = ClaveGuardada.Crear("2580", 1000);
        Assert.NotEqual(a.Hash, b.Hash);
        Assert.True(a.Coincide("2580"));
        Assert.False(a.Coincide("2581"));
    }

    [Fact]
    public void El_codigo_se_puede_escribir_a_mano()
    {
        var codigo = CodigoRecuperacion.Nuevo();
        Assert.Matches("^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$", codigo);
        Assert.Equal(CodigoRecuperacion.Normalizar(codigo), CodigoRecuperacion.Normalizar(codigo.ToLowerInvariant().Replace('-', ' ')));
    }

    [Fact]
    public void El_cajero_solo_vende()
    {
        foreach (var p in Enum.GetValues<Permiso>()) Assert.Equal(p == Permiso.Vender, Permisos.Tiene(Rol.Cajero, p));
    }
}

public class ComprobantePruebas
{
    private static readonly Negocio Local = new("Almacén de la Esquina Más Larga del Barrio", "Calle Falsa 123", "Abarrotes", Rubro.Almacen, 0);

    private static VentaDetalle Venta() => new(1, 42, new DateTime(2026, 12, 21, 10, 5, 0), 5487, 500, 4987, 4191, 796, 3, "Benjamín", "Caja 1", null, null, 7,
        [new LineaVenta(1, 1, "Queso laminado de campo con nombre muy largo para el papel", Unidad.Kilo, 1250, 3990, 4988, 1, 4987, 0, null, "sin sal")],
        [new PagoCalculado(MedioPago.Efectivo, 4990, 10_000, 5010)], []);

    [Theory]
    [InlineData(AnchoPapel.Mm58)]
    [InlineData(AnchoPapel.Mm80)]
    public void Siempre_dice_que_es_simulacion_y_cabe_en_el_papel(AnchoPapel ancho)
    {
        var c = new EmisorSimulado().Emitir(Local, Venta(), ancho);
        Assert.False(c.TieneValidezTributaria);
        var texto = string.Join("\n", c.Documento.Lineas.Select(l => l.Texto));
        Assert.Contains(EmisorSimulado.Leyenda, System.Text.RegularExpressions.Regex.Replace(texto, @"\s+", " "));
        Assert.All(c.Documento.Lineas, l => Assert.True(l.Texto.Length <= (l.Estilo == EstiloLinea.Grande ? (int)ancho / 2 : (int)ancho), l.Texto));
        Assert.Contains("$5.010", texto);
        Assert.Contains("000042", texto);
        Assert.Contains("IVA 19% incluido", texto);
    }

    [Fact]
    public void La_leyenda_va_completa_en_una_linea_en_ambos_anchos()
    {
        foreach (var ancho in Enum.GetValues<AnchoPapel>())
            Assert.True(new EmisorSimulado().Emitir(Local, Venta(), ancho).Documento.Lineas.Count(l => l.Texto.Trim() == EmisorSimulado.Leyenda) == 2 || (int)ancho < EmisorSimulado.Leyenda.Length);
    }

    [Fact]
    public void Un_codigo_leido_como_pago_no_se_acepta()
    {
        Assert.Equal(98_510, Cobro.Calcular(1490, [new(MedioPago.Efectivo, 100_000)]).Vuelto);
        Assert.Throws<ReglaException>(() => Cobro.Calcular(1490, [new(MedioPago.Efectivo, 78_000_054)]));
        Assert.Throws<ReglaException>(() => Cobro.Calcular(1490, [new(MedioPago.Efectivo, 7_800_000_000_054)]));
    }
}

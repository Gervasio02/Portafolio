using Caja.Datos;
using Caja.Dominio;
using Microsoft.Data.Sqlite;
using static Caja.Pruebas.NegocioDePrueba;

namespace Caja.Pruebas;

public sealed class VentasPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    public void Dispose() => _n.Dispose();

    [Fact]
    public void Una_venta_mueve_todo_a_la_vez()
    {
        var turno = _n.AbrirCaja();
        var queso = _n.Producto("Queso", 9990, 7000, 5, Unidad.Kilo);
        var v = _n.Vender(turno, Con(Linea(queso, 355)), monto: 5000);

        Assert.Equal(1, v.Numero);
        Assert.Equal(3546, v.Total); // 9990 × 0,355 = 3546,45
        Assert.Equal((3550, 4, 1450), (v.Pagos[0].Monto, v.Ajuste, v.Pagos[0].Vuelto));
        Assert.Equal(4645, _n.Stock(queso));
        Assert.Equal(23_550, _n.EfectivoEn(turno));
        _n.ExigirCuadratura();
    }

    [Fact]
    public async Task Cobrar_dos_veces_a_la_vez_no_duplica()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto();
        var solicitud = new SolicitudCobro("misma-clave", turno.Id, Con(Linea(p)), [new PagoIngresado(MedioPago.Efectivo, 2000)]);
        var ventas = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(() => _n.N.Ventas.Cobrar(_n.Cajero, solicitud))));

        Assert.Single(ventas.Select(v => v.Id).Distinct());
        Assert.Equal((1, 9000), (_n.Contar("ventas"), _n.Stock(p)));
        _n.ExigirCuadratura();
    }

    [Fact]
    public async Task Los_numeros_son_correlativos_aunque_vendan_dos_cajas()
    {
        _n.N.Turnos.AgregarCaja(_n.Dueno, "Caja 2");
        var uno = _n.AbrirCaja();
        var dos = _n.N.Turnos.Abrir(_n.Cajero, 2, 0);
        var p = _n.Producto(stock: 100);
        await Task.WhenAll(Enumerable.Range(0, 20).Select(i => Task.Run(() => _n.Vender(i % 2 == 0 ? uno : dos, Con(Linea(p))))));
        var numeros = _n.N.Ventas.Buscar(new FiltroVentas()).Select(v => v.Numero).Order();
        Assert.Equal(Enumerable.Range(1, 20).Select(i => (long)i), numeros);
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Si_falla_a_la_mitad_no_queda_nada()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto();
        // Un trigger de prueba hace fallar el último paso, cuando la venta y el stock ya se escribieron.
        _n.N.Bd.Escribir(cn => cn.Ejecutar("CREATE TRIGGER falla BEFORE INSERT ON movimientos_caja WHEN NEW.tipo = 'Venta' BEGIN SELECT RAISE(ABORT, 'corte'); END"));
        Assert.Throws<SqliteException>(() => _n.Vender(turno, Con(Linea(p))));
        Assert.Equal((0, 0, 0, 10_000), (_n.Contar("ventas"), _n.Contar("venta_lineas"), _n.Contar("pagos"), _n.Stock(p)));

        _n.N.Bd.Escribir(cn => cn.Ejecutar("DROP TRIGGER falla"));
        Assert.Equal(1, _n.Vender(turno, Con(Linea(p))).Numero); // el número tampoco se perdió
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Sin_caja_abierta_no_se_vende()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto();
        _n.N.Turnos.Cerrar(_n.Cajero, turno.Id, 20_000, null);
        Assert.Contains("caja está cerrada", Assert.Throws<ReglaException>(() => _n.Vender(turno, Con(Linea(p)))).Message);
    }

    [Fact]
    public void El_cajero_no_puede_cobrar_otro_precio()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(precio: 1490);
        var c = Con(new LineaCarrito { ProductoId = p.Id, Descripcion = p.Nombre, PrecioBase = 100 });
        Assert.Equal(Permiso.CambiarPrecio, Assert.Throws<FaltaPermisoException>(() => _n.Vender(turno, c)).Permiso);
        var autorizado = _n.N.Usuarios.Autorizar(_n.Cajero, _n.Dueno.UsuarioId, PinDueno, Permiso.CambiarPrecio);
        Assert.Equal(100, _n.Vender(turno, c, quien: autorizado).Total);
        var accion = _n.N.Ajustes.Acciones(_n.Dueno)[0];
        Assert.Equal(("Precio distinto", "Dueña"), (accion.Accion, accion.AutorizadoPor));
        Assert.Contains("vale $1.490 y se cobra a $100", accion.Detalle);
    }

    [Fact]
    public void Un_permiso_no_sirve_para_otra_cosa()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(precio: 1000);
        var c = Con(new LineaCarrito { ProductoId = p.Id, Descripcion = p.Nombre, PrecioBase = 900 });
        c.Descuento = new(TipoDescuento.Porcentaje, 100);
        var precio = _n.N.Usuarios.Autorizar(_n.Cajero, _n.Dueno.UsuarioId, PinDueno, Permiso.CambiarPrecio);
        var falta = Assert.Throws<FaltaPermisoException>(() => _n.Vender(turno, c, quien: precio));
        Assert.Equal(Permiso.DescuentoMayor, falta.Permiso);
        Assert.Contains("100 %", falta.Message);
        Assert.Throws<FaltaPermisoException>(() => _n.N.Catalogo.Quitar(precio, p.Id));
        Assert.Equal(0, _n.Vender(turno, c, quien: precio.Con(_n.Dueno.UsuarioId, Permiso.DescuentoMayor)).Total);
    }

    [Fact]
    public void Cobrar_borra_la_venta_pendiente_en_la_misma_operacion()
    {
        var turno = _n.AbrirCaja();
        var c = Con(Linea(_n.Producto()));
        _n.N.Ventas.GuardarBorrador(turno.CajaId, c);
        Assert.NotNull(_n.N.Ventas.Borrador(turno.CajaId));
        _n.Vender(turno, c);
        Assert.Null(_n.N.Ventas.Borrador(turno.CajaId));
    }

    [Fact]
    public void Diez_por_ciento_justo_no_pide_permiso_por_el_redondeo()
    {
        var turno = _n.AbrirCaja();
        var c = Con(Linea(_n.Producto(precio: 1485)));
        c.Descuento = new(TipoDescuento.Porcentaje, 10);
        Assert.Equal(1336, _n.Vender(turno, c, MedioPago.Tarjeta).Total);
    }

    [Fact]
    public void El_abono_en_efectivo_entra_redondeado_y_salda_la_deuda()
    {
        var turno = _n.AbrirCaja(0);
        var cliente = _n.N.Clientes.Guardar(_n.Dueno, null, "Rosa Ejemplo", null, null);
        _n.Vender(turno, Con(Linea(_n.Producto(precio: 4461))), MedioPago.Fiado, cliente: cliente);
        Assert.Equal(4460, _n.N.Clientes.Abonar(_n.Cajero, "a", cliente, 4461, MedioPago.Efectivo, turno.Id));
        Assert.Equal((0, 4460), (_n.N.Clientes.PorId(cliente)!.Saldo, _n.EfectivoEn(turno)));
    }

    [Fact]
    public void La_ganancia_la_ve_el_dueno_o_quien_el_autorice()
    {
        var turno = _n.AbrirCaja();
        _n.Vender(turno, Con(Linea(_n.Producto())));
        var hoy = DateOnly.FromDateTime(_n.Reloj.GetLocalNow().DateTime);
        var cajero = _n.N.Informes.Resumen(_n.Cajero, hoy, hoy);
        Assert.Null(cajero.Ganancia);
        Assert.Empty(cajero.PorMedio);
        Assert.NotNull(_n.N.Informes.Resumen(_n.Cajero.Con(_n.Dueno.UsuarioId, Permiso.VerGanancias), hoy, hoy).Ganancia);
        Assert.Null(_n.N.Informes.Resumen(_n.Cajero.Con(_n.Dueno.UsuarioId, Permiso.Anular), hoy, hoy).Ganancia);
    }

    [Fact]
    public void El_tope_de_descuento_del_cajero_se_respeta()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(precio: 1000);
        var c = Con(Linea(p));
        c.Descuento = new(TipoDescuento.Porcentaje, 10);
        Assert.Equal(900, _n.Vender(turno, c).Total);
        c.Descuento = new(TipoDescuento.Porcentaje, 11);
        Assert.Throws<FaltaPermisoException>(() => _n.Vender(turno, c));
        c.Descuento = Descuento.Ninguno;
        c.Lineas[0].Descuento = new(TipoDescuento.Pesos, 900);
        Assert.Throws<FaltaPermisoException>(() => _n.Vender(turno, c));
        Assert.Equal(100, _n.Vender(turno, c, quien: _n.Dueno).Total);
    }

    [Fact]
    public void Avisa_o_impide_vender_sin_stock_segun_el_ajuste()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(stock: 1);
        _n.Vender(turno, Con(Linea(p, 2000)));
        Assert.Equal(-1000, _n.Stock(p));
        _n.N.Ajustes.Poner(_n.Dueno, ServicioAjustes.VenderSinStock, "0");
        Assert.Contains("Solo quedan", Assert.Throws<ReglaException>(() => _n.Vender(turno, Con(Linea(p)))).Message);
    }

    [Fact]
    public void Un_combo_descuenta_sus_partes_y_las_devuelve()
    {
        var turno = _n.AbrirCaja();
        var pan = _n.Producto("Completo", 2500, 1000, 20);
        var bebida = _n.Producto("Bebida", 1200, 600, 20);
        var id = _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Nombre = "Combo", Precio = 3500, Combo = [new(pan.Id, "", 1000), new(bebida.Id, "", 2000)] });
        var combo = _n.N.Catalogo.PorId(id)!;
        var v = _n.Vender(turno, Con(Linea(combo, 3000)));
        Assert.Equal((17_000, 14_000), (_n.Stock(pan), _n.Stock(bebida)));
        _n.N.Ventas.Devolver(_n.Dueno, "d", v.Id, turno.Id, "se arrepintió", true, [new(v.Lineas[0].Id, 1000)]);
        Assert.Equal((18_000, 16_000), (_n.Stock(pan), _n.Stock(bebida)));
        Assert.Equal(6600, _n.N.Bd.Leer(cn => cn.Escalar<long>("SELECT costo * cantidad_mil / 1000 FROM venta_lineas")));
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Los_agregados_suman_al_precio_y_no_se_pueden_inventar()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto("Completo", 2500);
        var palta = _n.N.Catalogo.GuardarAgregado(_n.Dueno, null, "Palta", 800);
        LineaCarrito Con_(AgregadoElegido a) => new() { ProductoId = p.Id, Descripcion = p.Nombre, PrecioBase = 2500, Agregados = [a] };
        Assert.Equal(3300, _n.Vender(turno, Con(Con_(new(palta, "Palta", 800)))).Total);
        Assert.Throws<FaltaPermisoException>(() => _n.Vender(turno, Con(Con_(new(palta, "Palta", 0)))));
        Assert.Throws<FaltaPermisoException>(() => _n.Vender(turno, Con(Con_(new(null, "Palta", 0)))));
    }

    [Fact]
    public void Lo_dejado_en_espera_vuelve_con_el_precio_de_hoy()
    {
        var p = _n.Producto(precio: 1000);
        _n.N.Ventas.DejarEnEspera(_n.Cajero, "Señora Rosa", Con(Linea(p, 2000)));
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Id = p.Id, Nombre = p.Nombre, Precio = 1200 });
        var espera = Assert.Single(_n.N.Ventas.EnEspera());
        Assert.Equal(2400, _n.N.Ventas.Retomar(espera.Id).Total);
        Assert.Empty(_n.N.Ventas.EnEspera());
        Assert.Throws<ReglaException>(() => _n.N.Ventas.Retomar(espera.Id));
    }

    [Fact]
    public void El_borrador_de_la_venta_sobrevive_a_un_corte()
    {
        var p = _n.Producto();
        _n.N.Ventas.GuardarBorrador(1, Con(Linea(p, 3000)));
        Assert.Equal(3000, _n.N.Ventas.Borrador(1)!.Lineas[0].CantidadMil);
        Assert.Null(_n.N.Ventas.Borrador(2));
        _n.N.Ventas.GuardarBorrador(1, null);
        Assert.Null(_n.N.Ventas.Borrador(1));
    }

    [Fact]
    public void Una_cotizacion_mantiene_el_precio_y_se_vende_una_vez()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(precio: 1000);
        var cot = _n.N.Ventas.Cotizar(_n.Cajero, "Constructora Ficticia", Con(Linea(p, 5000)));
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Id = p.Id, Nombre = p.Nombre, Precio = 1500 });

        var (carrito, vencida) = _n.N.Ventas.AbrirCotizacion(cot.Id);
        Assert.False(vencida);
        SolicitudCobro Pedir(Carrito c) => new(Guid.NewGuid().ToString(), turno.Id, c, [new PagoIngresado(MedioPago.Tarjeta, c.Total)], CotizacionId: cot.Id);
        var mas = Con(Linea(p with { Precio = 1000 }, 50_000));
        Assert.Throws<FaltaPermisoException>(() => _n.N.Ventas.Cobrar(_n.Cajero, Pedir(mas))); // no sirve para llevar más al precio viejo
        Assert.Equal(5000, _n.N.Ventas.Cobrar(_n.Cajero, Pedir(carrito)).Total);
        Assert.Throws<ReglaException>(() => _n.N.Ventas.Cobrar(_n.Cajero, Pedir(carrito)));
        Assert.Equal(1, _n.N.Ventas.Cotizaciones()[0].NumeroVenta);
    }

    [Fact]
    public void Una_cotizacion_vencida_usa_los_precios_de_hoy()
    {
        var p = _n.Producto(precio: 1000);
        var cot = _n.N.Ventas.Cotizar(_n.Cajero, "", Con(Linea(p)), 5);
        _n.N.Catalogo.Guardar(_n.Dueno, new DatosProducto { Id = p.Id, Nombre = p.Nombre, Precio = 1500 });
        _n.Reloj.Avanzar(TimeSpan.FromDays(6));
        var (carrito, vencida) = _n.N.Ventas.AbrirCotizacion(cot.Id);
        Assert.True(vencida);
        Assert.Equal(1500, carrito.Total);
    }

    [Fact]
    public void El_numero_de_pedido_parte_de_uno_cada_dia()
    {
        using var n = new NegocioDePrueba(Capacidades.Pedidos);
        var turno = n.AbrirCaja();
        var p = n.Producto();
        Assert.Equal((1, 2), (n.Vender(turno, Con(Linea(p))).NumeroPedido, n.Vender(turno, Con(Linea(p))).NumeroPedido));
        n.N.Ventas.CambiarEstado(n.Cajero, n.N.Ventas.Pedidos()[0].VentaId, EstadoPedido.Entregado);
        n.Reloj.Avanzar(TimeSpan.FromDays(1));
        Assert.Equal(1, n.Vender(turno, Con(Linea(p))).NumeroPedido);
        Assert.Equal(2, n.N.Ventas.Pedidos().Count); // el de hoy y el de ayer sin entregar
    }

    [Fact]
    public void Se_encuentra_una_compra_por_numero_cliente_producto_y_fecha()
    {
        var turno = _n.AbrirCaja();
        var arroz = _n.Producto("Arroz");
        var azucar = _n.Producto("Azúcar flor");
        var rosa = _n.N.Clientes.Guardar(_n.Cajero, null, "Rosa Núñez", null, null);
        _n.Vender(turno, Con(Linea(arroz)));
        _n.Vender(turno, Con(Linea(azucar)), MedioPago.Fiado, cliente: rosa);
        _n.Reloj.Avanzar(TimeSpan.FromDays(1));
        _n.Vender(turno, Con(Linea(arroz)));
        long[] Numeros(FiltroVentas f) => [.. _n.N.Ventas.Buscar(f).Select(v => v.Numero)];
        Assert.Equal([2], Numeros(new(Texto: "nunez")));
        Assert.Equal([2], Numeros(new(Texto: "AZUCAR")));
        Assert.Equal([3, 1], Numeros(new(Texto: "arroz")));
        Assert.Equal([1], Numeros(new(Texto: "1")));
        Assert.Equal([3], Numeros(new(Desde: new DateOnly(2026, 12, 22))));
        Assert.Empty(Numeros(new(Texto: "100%")));
    }

    [Theory]
    [InlineData("ventas")]
    [InlineData("pagos")]
    [InlineData("movimientos_caja")]
    [InlineData("movimientos_stock")]
    [InlineData("acciones")]
    public void Los_libros_no_se_editan_ni_se_borran(string tabla)
    {
        _n.Vender(_n.AbrirCaja(), Con(Linea(_n.Producto())));
        Assert.Contains("inalterable", Assert.Throws<SqliteException>(() => _n.N.Bd.Escribir(cn => cn.Ejecutar($"DELETE FROM {tabla}"))).Message);
        Assert.Contains("inalterable", Assert.Throws<SqliteException>(() => _n.N.Bd.Escribir(cn => cn.Ejecutar($"UPDATE {tabla} SET id = id"))).Message);
    }
}

public sealed class DevolucionesPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    public void Dispose() => _n.Dispose();

    [Fact]
    public void Anular_devuelve_dinero_y_stock_sin_borrar_la_venta()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(precio: 1487);
        var v = _n.Vender(turno, Con(Linea(p, 3000)));
        var anulada = _n.N.Ventas.Devolver(_n.Dueno, "a", v.Id, turno.Id, "Error al marcar", true);
        Assert.True(anulada.Anulada);
        Assert.Equal((4461, 4461), (anulada.Total, anulada.Devuelto));
        Assert.Equal((20_000, 10_000), (_n.EfectivoEn(turno), _n.Stock(p)));
        Assert.Throws<ReglaException>(() => _n.N.Ventas.Devolver(_n.Dueno, "b", v.Id, turno.Id, "otra vez", true));
        _n.N.Ventas.Devolver(_n.Dueno, "a", v.Id, turno.Id, "doble clic", true); // misma clave: no hace nada
        Assert.Equal(1, _n.Contar("devoluciones"));
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Devolver_por_partes_nunca_entrega_mas_de_lo_pagado()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(precio: 333);
        var c = Con(Linea(p, 7000));
        c.Descuento = new(TipoDescuento.Pesos, 100);
        var v = _n.Vender(turno, c);
        for (var i = 0; i < 7; i++) _n.N.Ventas.Devolver(_n.Dueno, $"{i}", v.Id, turno.Id, "parcial", true, [new(v.Lineas[0].Id, 1000)]);
        Assert.Equal((20_000, 10_000), (_n.EfectivoEn(turno), _n.Stock(p)));
        Assert.Equal(v.Total, _n.N.Ventas.Detalle(v.Id).Devuelto);
        Assert.Throws<ReglaException>(() => _n.N.Ventas.Devolver(_n.Dueno, "x", v.Id, turno.Id, "de más", true, [new(v.Lineas[0].Id, 1000)]));
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Un_pago_mixto_rebaja_primero_el_fiado()
    {
        var turno = _n.AbrirCaja();
        var p = _n.Producto(precio: 1000);
        var cliente = _n.N.Clientes.Guardar(_n.Cajero, null, "Pedro", null, null);
        var v = _n.N.Ventas.Cobrar(_n.Cajero, new SolicitudCobro("m", turno.Id, Con(Linea(p, 5000)),
            [new(MedioPago.Fiado, 2000), new(MedioPago.Tarjeta, 1000), new(MedioPago.Efectivo, 2000)], cliente));
        _n.N.Ventas.Devolver(_n.Dueno, "d1", v.Id, turno.Id, "parcial", false, [new(v.Lineas[0].Id, 3000)]);
        Assert.Equal((0, 21_000, 5000), (_n.N.Clientes.PorId(cliente)!.Saldo, _n.EfectivoEn(turno), _n.Stock(p)));
        var final = _n.N.Ventas.Devolver(_n.Dueno, "d2", v.Id, turno.Id, "resto", true);
        Assert.Equal([(MedioPago.Efectivo, 1000L), (MedioPago.Tarjeta, 1000L)], final.Devoluciones[1].Medios.OrderBy(m => m.Medio));
        Assert.Equal((20_000, 7000), (_n.EfectivoEn(turno), _n.Stock(p)));
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Solo_el_dueno_anula_y_queda_registrado_quien_autorizo()
    {
        var turno = _n.AbrirCaja();
        var v = _n.Vender(turno, Con(Linea(_n.Producto())));
        Assert.Throws<FaltaPermisoException>(() => _n.N.Ventas.Devolver(_n.Cajero, "a", v.Id, turno.Id, "x", true));
        var autorizado = _n.N.Usuarios.Autorizar(_n.Cajero, _n.Dueno.UsuarioId, NegocioDePrueba.PinDueno, Permiso.Anular);
        _n.N.Ventas.Devolver(autorizado, "a", v.Id, turno.Id, "Cliente se arrepintió", true);
        var accion = _n.N.Ajustes.Acciones(_n.Dueno)[0];
        Assert.Equal(("Anulación", "Cajero", "Dueña"), (accion.Accion, accion.Usuario, accion.AutorizadoPor));
    }

    [Fact]
    public void No_entrega_efectivo_que_no_hay()
    {
        var turno = _n.AbrirCaja(0);
        var v = _n.Vender(turno, Con(Linea(_n.Producto(precio: 5000))));
        _n.N.Turnos.Retirar(_n.Cajero, turno.Id, 4000, "banco");
        Assert.Contains("No hay tanto efectivo", Assert.Throws<ReglaException>(() => _n.N.Ventas.Devolver(_n.Dueno, "a", v.Id, turno.Id, "x", true)).Message);
        _n.N.Turnos.Ingresar(_n.Cajero, turno.Id, 4000, "vuelve");
        Assert.True(_n.N.Ventas.Devolver(_n.Dueno, "a", v.Id, turno.Id, "x", true).Anulada);
    }
}

public sealed class CajaYFiadoPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    public void Dispose() => _n.Dispose();

    [Fact]
    public void El_cierre_cuadra_y_solo_muestra_lo_esperado_al_terminar()
    {
        var t = _n.AbrirCaja(20_000);
        var p = _n.Producto(precio: 1500);
        _n.Vender(t, Con(Linea(p, 2000)));
        _n.Vender(t, Con(Linea(p)), MedioPago.Tarjeta);
        _n.N.Turnos.Ingresar(_n.Cajero, t.Id, 5000, "Sencillo");
        _n.N.Turnos.Retirar(_n.Cajero, t.Id, 8000, "Pan");
        Assert.Null(_n.N.Turnos.Resumen(t.Id).Esperado);

        var r = _n.N.Turnos.Cerrar(_n.Cajero, t.Id, 19_500, "faltó sencillo");
        Assert.Equal((20_000, -500, 2, 4500), (r.Esperado, r.Turno.Diferencia, r.Ventas, r.TotalVendido));
        Assert.Throws<ReglaException>(() => _n.N.Turnos.Cerrar(_n.Cajero, t.Id, 20_000, null));
        Assert.Throws<ReglaException>(() => _n.N.Turnos.Ingresar(_n.Cajero, t.Id, 1, "tarde"));
        Assert.Throws<Microsoft.Data.Sqlite.SqliteException>(() => _n.N.Bd.Escribir(cn => cn.Ejecutar("UPDATE turnos SET contado = 20000")));
        Assert.Contains("Falta", string.Join('\n', Papeles.Cierre(_n.N.Ajustes.Negocio()!, r, AnchoPapel.Mm58).Lineas.Select(l => l.Texto)));
    }

    [Fact]
    public void Una_caja_no_se_abre_dos_veces()
    {
        _n.AbrirCaja();
        Assert.Throws<ReglaException>(() => _n.AbrirCaja());
    }

    [Fact]
    public void Retirar_pide_motivo_y_efectivo_suficiente()
    {
        var t = _n.AbrirCaja(1000);
        Assert.Throws<ReglaException>(() => _n.N.Turnos.Retirar(_n.Cajero, t.Id, 500, " "));
        Assert.Throws<ReglaException>(() => _n.N.Turnos.Retirar(_n.Cajero, t.Id, 1001, "x"));
        Assert.Throws<ReglaException>(() => _n.N.Turnos.Ingresar(_n.Cajero, t.Id, -5, "x"));
    }

    [Fact]
    public void Fiar_respeta_el_limite_y_los_abonos_bajan_la_deuda()
    {
        var t = _n.AbrirCaja();
        var p = _n.Producto(precio: 10_000, stock: 50);
        var c = _n.N.Clientes.Guardar(_n.Dueno, null, "Rosa", null, 25_000);
        _n.Vender(t, Con(Linea(p, 2000)), MedioPago.Fiado, cliente: c);
        Assert.Throws<ReglaException>(() => _n.Vender(t, Con(Linea(p)), MedioPago.Fiado));
        Assert.Equal(Permiso.FiadoSobreLimite, Assert.Throws<FaltaPermisoException>(() => _n.Vender(t, Con(Linea(p)), MedioPago.Fiado, cliente: c)).Permiso);

        _n.N.Clientes.Abonar(_n.Cajero, "ab1", c, 15_000, MedioPago.Efectivo, t.Id);
        _n.N.Clientes.Abonar(_n.Cajero, "ab1", c, 15_000, MedioPago.Efectivo, t.Id); // doble clic
        Assert.Equal((5000, 35_000), (_n.N.Clientes.PorId(c)!.Saldo, _n.EfectivoEn(t)));
        Assert.Throws<ReglaException>(() => _n.N.Clientes.Abonar(_n.Cajero, "ab2", c, 5001, MedioPago.Efectivo, t.Id));
        _n.Vender(t, Con(Linea(p)), MedioPago.Fiado, cliente: c);
        _n.N.Clientes.Abonar(_n.Cajero, "ab3", c, 15_000, MedioPago.Transferencia, null);
        Assert.Equal((0, 35_000), (_n.N.Clientes.PorId(c)!.Saldo, _n.EfectivoEn(t)));
        Assert.Equal(5, _n.N.Clientes.Movimientos(c).Count + 1);
    }

    [Fact]
    public void El_cajero_no_sube_limites_ni_borra_clientes()
    {
        var c = _n.N.Clientes.Guardar(_n.Cajero, null, "Rosa", "casa 14", null);
        Assert.Throws<FaltaPermisoException>(() => _n.N.Clientes.Guardar(_n.Cajero, c, "Rosa", null, 999_999));
        Assert.Throws<FaltaPermisoException>(() => _n.N.Clientes.BorrarDatos(_n.Cajero, c));
    }

    [Fact]
    public void Borrar_un_cliente_elimina_su_nombre_de_toda_la_base()
    {
        var t = _n.AbrirCaja();
        var c = _n.N.Clientes.Guardar(_n.Cajero, null, "Zenobia Irrepetible", "+56 9 0000 1111", null);
        var v = _n.Vender(t, Con(Linea(_n.Producto(precio: 1000))), MedioPago.Fiado, cliente: c);
        Assert.Throws<ReglaException>(() => _n.N.Clientes.BorrarDatos(_n.Dueno, c));
        _n.N.Clientes.Abonar(_n.Cajero, "x", c, 1000, MedioPago.Efectivo, t.Id);
        _n.N.Clientes.BorrarDatos(_n.Dueno, c);
        Assert.DoesNotContain("Zenobia", _n.N.Ventas.Detalle(v.Id).Cliente);
        Assert.Empty(_n.N.Clientes.Buscar());
        Assert.DoesNotContain(_n.N.Ajustes.Acciones(_n.Dueno), a => a.Detalle.Contains("Zenobia"));
    }

    [Fact]
    public void Los_informes_restan_devoluciones_y_ocultan_ganancias_al_cajero()
    {
        var t = _n.AbrirCaja();
        var p = _n.Producto(precio: 1190, costo: 595);
        var v = _n.Vender(t, Con(Linea(p, 4000)));
        _n.N.Ventas.Devolver(_n.Dueno, "d", v.Id, t.Id, "x", true, [new(v.Lineas[0].Id, 1000)]);
        _n.N.Inventario.Merma(_n.Dueno, p.Id, 2000, "roto");
        var hoy = new DateOnly(2026, 12, 21);
        var r = _n.N.Informes.Resumen(_n.Dueno, hoy, hoy);
        Assert.Equal((4760, 1190, 3570, 1500, 1190), (r.Vendido, r.Devuelto, r.Neto, r.Ganancia, r.Merma));
        Assert.Equal(3570, r.PorMedio[MedioPago.Efectivo]);
        var cajero = _n.N.Informes.Resumen(_n.Cajero, hoy, hoy);
        Assert.Null(cajero.Ganancia);
        Assert.Null(cajero.Merma);
        Assert.Equal((3000, 3570), _n.N.Informes.MasVendidos(hoy, hoy).Select(m => (m.CantidadMil, m.Total)).Single());
        Assert.Equal([0, 3570], _n.N.Informes.PorDia(hoy.AddDays(-1), hoy).Select(d => d.Total));

        // Una venta sin devoluciones y otra anulada: la anulada no cuenta ni baja el promedio.
        var queso = _n.Producto("Queso", precio: 10_000);
        _n.Vender(t, Con(Linea(queso)));
        var error = _n.Vender(t, Con(Linea(queso, 5000)));
        _n.N.Ventas.Devolver(_n.Dueno, "e", error.Id, t.Id, "Error al marcar", true);
        Assert.Equal(["Queso", p.Nombre], _n.N.Informes.MasVendidos(hoy, hoy).Select(m => m.Producto));
        var conAnulada = _n.N.Informes.Resumen(_n.Dueno, hoy, hoy);
        Assert.Equal((2, 13_570, 6785), (conAnulada.Ventas, conAnulada.Neto, conAnulada.Promedio));
    }

    [Fact]
    public void El_pedido_anulado_sale_de_la_lista_y_al_entregar_se_borra_el_nombre()
    {
        using var n = new NegocioDePrueba(Capacidades.Pedidos);
        var turno = n.AbrirCaja();
        var (a, b) = (n.Vender(turno, Con(Linea(n.Producto()))), n.Vender(turno, Con(Linea(n.Producto("Café")))));
        n.N.Ventas.Devolver(n.Dueno, "p", a.Id, turno.Id, "x", true);
        Assert.Equal(b.Id, Assert.Single(n.N.Ventas.Pedidos()).VentaId);
        n.N.Bd.Escribir(cn => cn.Ejecutar("UPDATE pedidos SET nombre = 'Camila'"));
        n.N.Ventas.CambiarEstado(n.Cajero, b.Id, EstadoPedido.Entregado);
        Assert.Null(n.N.Ventas.Pedidos().Single(x => x.VentaId == b.Id).Nombre);
    }
}

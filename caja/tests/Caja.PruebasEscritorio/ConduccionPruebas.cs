using System.IO;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Threading;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Controles;
using Caja.Escritorio.Dialogos;
using Caja.Escritorio.Estado;
using Caja.Escritorio.Pantallas;

namespace Caja.PruebasEscritorio;

/// <summary>Lo que pasa entre pantallas y cuadros, sin ventana: cada prueba corre en un hilo con su propia cola, como la app.</summary>
public sealed class ConduccionPruebas : IDisposable
{
    private const string PinDueno = "2580", PinCajero = "1470";
    private readonly CarpetaDatos _carpeta = new(Path.Combine(Path.GetTempPath(), "caja-pruebas", Guid.NewGuid().ToString("N")));

    public ConduccionPruebas()
    {
        using var n = Nucleo.Abrir(_carpeta, null, 1000);
        n.Ajustes.GuardarNegocio(null, new Negocio("Negocio de prueba", null, null, Rubro.Otro, Capacidades.Ninguna));
        var (dueno, _) = n.Usuarios.CrearPrimerDueno("Dueña", PinDueno);
        var q = new Operador(dueno.Id);
        n.Usuarios.Crear(q, "Cajero", Rol.Cajero, PinCajero);
        n.Catalogo.Guardar(q, new DatosProducto { Nombre = "Arroz", Precio = 1000, Costo = 700, StockInicialMil = 50_000 });
        n.Turnos.Abrir(q, 1, 10_000);
    }

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try { Directory.Delete(_carpeta.Raiz, true); } catch (IOException) { }
    }

    [Fact]
    public void Bloquear_con_un_cuadro_abierto_lo_cierra_y_pide_el_pin() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Cajero);
        var boleta = p.Preguntar("Venta lista", "Vuelto", "Siguiente venta");
        p.Bloquear();
        Assert.False(p.HayCuadro);
        Assert.IsType<IngresoVM>(p.Vista);
        Assert.False(await boleta);
    });

    [Fact]
    public void El_codigo_de_recuperacion_no_se_pierde_al_bloquear() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Dueno);
        _ = p.Mostrar(new CuadroCodigo(p, "AAAAA-BBBBB-CCCCC-DDDDD"));
        p.Bloquear();
        Assert.IsType<CuadroCodigo>(p.Cuadro);
    });

    [Fact]
    public void Al_salir_de_la_practica_se_pide_el_pin() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Dueno);
        p.EntrarPractica(false);
        Assert.True(p.Ctx!.EsPractica);
        _ = p.Mostrar(new CuadroCodigo(p, "AAAAA-BBBBB-CCCCC-DDDDD"));
        p.SalirPractica();
        Assert.False(p.Ctx!.EsPractica);
        Assert.IsType<IngresoVM>(p.Vista);
    });

    [Fact]
    public void Lo_que_vuelve_en_mal_estado_no_regresa_al_stock() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Dueno);
        var linea = new LineaVenta(1, 1, "Arroz", Unidad.Unidad, 1000, 1000, 1000, 0, 1000, 0, null, null);
        var venta = new VentaDetalle(1, 1, DateTime.Now, 1000, 0, 1000, 840, 160, 0, "Dueña", "Caja 1", null, null, null, [linea], [], []);
        var c = new CuadroDevolucion(p, venta, completa: false);
        Assert.True(c.VuelveAlStock);
        c.UsarMotivoCommand.Execute(c.Motivos[1]);
        Assert.False(c.VuelveAlStock);
    });

    [Fact]
    public void Dos_ctrl_enter_seguidos_no_cobran() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Cajero);
        using var teclado = new Teclado(ctrl: true);
        var cobro = p.Mostrar(new CuadroCobro(p, UnArroz(p), null));
        using var sinCtrl = new Teclado(ctrl: false);
        Assert.True(p.Tecla(teclado.Aprieta(Key.Enter)));
        Assert.True(p.Tecla(sinCtrl.Aprieta(Key.Enter))); // Ctrl se soltó un instante antes
        await Task.Delay(900);
        Assert.False(cobro.IsCompleted);
        Assert.Empty(p.Ctx!.N.Ventas.Buscar(new()));
        p.Tecla(teclado.Aprieta(Key.Enter));
        p.Tecla(teclado.Aprieta(Key.Enter));
        Assert.Equal(1000, (await cobro)!.Total);
        Assert.Single(p.Ctx.N.Ventas.Buscar(new()));

        // El toque de más tampoco cierra el vuelto ni gasta un intento del PIN del dueño.
        var vuelto = p.Preguntar("Venta lista", "Vuelto", "Siguiente venta");
        Assert.True(p.Tecla(teclado.Aprieta(Key.Enter)));
        Assert.False(vuelto.IsCompleted);
        p.Cuadro!.Cancelar();
        await vuelto;
        var permiso = p.Pedir(q => p.Ctx.N.Ajustes.Acciones(q));
        await Hasta(() => p.Cuadro is CuadroPin);
        await p.Cuadro!.Aceptar();
        Assert.Null(p.Cuadro.Error);
        p.Cuadro.Cancelar();
        Assert.False((await permiso).Bien);
    });

    [Fact]
    public void Ctrl_enter_abre_el_cobro_y_ni_enter_ni_f12_lo_hacen() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Cajero);
        var vender = Assert.IsType<VenderVM>(((TrabajoVM)p.Vista!).Pantalla);
        vender.Cargar(UnArroz(p), 1);
        using (var solo = new Teclado(ctrl: false))
        {
            p.Tecla(solo.Aprieta(Key.Enter)); // como lo manda el lector de código de barras
            p.Tecla(solo.Aprieta(Key.F12));
            Assert.False(p.HayCuadro);
        }
        using var ctrl = new Teclado(ctrl: true);
        Assert.True(p.Tecla(ctrl.Aprieta(Key.Enter)));
        Assert.IsType<CuadroCobro>(p.Cuadro);
    });

    [Fact]
    public void Todas_las_pantallas_y_la_ayuda_se_abren_sin_teclas_f() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Dueno);
        var trabajo = (TrabajoVM)p.Vista!;
        using var ctrl = new Teclado(ctrl: true);
        foreach (var destino in trabajo.Destinos)
        {
            Assert.True(p.Tecla(ctrl.Aprieta(Key.D0 + destino.Numero)));
            Assert.Same(destino.Pantalla, trabajo.Pantalla);
        }
        Assert.True(p.Tecla(ctrl.Aprieta(Key.NumPad1)));
        Assert.IsType<VenderVM>(trabajo.Pantalla);
        Assert.True(p.Tecla(ctrl.Aprieta(Key.H)));
        Assert.IsType<CuadroAyuda>(p.Cuadro);
    });

    [Fact]
    public void El_pin_se_escribe_desde_la_primera_tecla() => EnPantalla(async p =>
    {
        await Hasta(() => p.Vista is IngresoVM);
        using var teclado = new Teclado(ctrl: false);
        Escribir(p, "25"); // apenas aparece
        var ingreso = (IngresoVM)p.Vista!;
        Assert.Equal("25", ingreso.Pin);
        ingreso.Persona = ingreso.Personas.First(x => x.Usuario.Rol == Rol.Cajero);
        Assert.Equal("", ingreso.Pin);
        Escribir(p, "9999"); // después de elegir perfil
        p.Tecla(teclado.Aprieta(Key.Enter));
        Escribir(p, "14"); // mientras todavía revisa el PIN errado
        await Hasta(() => ingreso.Error is not null);
        Assert.False(p.Escribir("a"));
        Escribir(p, "78");
        Assert.True(p.Tecla(teclado.Aprieta(Key.Back)));
        Escribir(p, "0");
        Assert.Equal(PinCajero, ingreso.Pin);
        p.Tecla(teclado.Aprieta(Key.Enter));
        await Hasta(() => p.Vista is TrabajoVM);
        Assert.False(p.Escribir("1")); // adentro, los números son de cada campo

        p.Bloquear();
        Escribir(p, PinCajero); // al desbloquear
        p.Tecla(teclado.Aprieta(Key.Enter));
        await Hasta(() => p.Vista is TrabajoVM);

        var permiso = p.Pedir(q => p.Ctx!.N.Ajustes.Acciones(q)); // el PIN del dueño
        await Hasta(() => p.Cuadro is CuadroPin);
        Escribir(p, "9999");
        p.Tecla(teclado.Aprieta(Key.Enter));
        Escribir(p, PinDueno);
        await Hasta(() => ((CuadroPin)p.Cuadro!).Error is not null);
        Assert.Equal(PinDueno, ((CuadroPin)p.Cuadro!).Pin);
        p.Tecla(teclado.Aprieta(Key.Enter));
        Assert.True((await permiso).Bien);

        static void Escribir(Principal p, string numeros) { foreach (var n in numeros) Assert.True(p.Escribir(n.ToString())); }
    });

    [Fact]
    public void El_teclado_numerico_sirve_aunque_bloq_num_este_apagado()
    {
        const long extendida = 1 << 24;
        Key[] teclas = [Key.Insert, Key.End, Key.Down, Key.PageDown, Key.Left, Key.Clear, Key.Right, Key.Home, Key.Up, Key.PageUp];
        Assert.Equal("0123456789", string.Concat(teclas.Select(t => TecladoNumerico.Numero(t, 1))));
        Assert.All(teclas, t => Assert.Equal("", TecladoNumerico.Numero(t, extendida | 1))); // las flechas de verdad siguen siendo flechas
        Assert.Equal((",", ""), (TecladoNumerico.Numero(Key.Delete, 1), TecladoNumerico.Numero(Key.Delete, extendida | 1))); // la coma, y Suprimir
    }

    [Fact]
    public void La_entrada_de_un_negocio_real_no_muestra_pin_ni_rol() => EnPantalla(async p =>
    {
        await Hasta(() => p.Vista is IngresoVM);
        var ingreso = (IngresoVM)p.Vista!;
        Assert.False(ingreso.EsDemo);
        Assert.All(ingreso.Personas, x => Assert.Null(x.Demo));
        Assert.All(ingreso.Personas, x => Assert.Equal(x.Nombre, x.ToString()));
    });

    [Fact]
    public void La_entrada_de_la_demostracion_muestra_rol_y_pin()
    {
        var demo = new CarpetaDatos(Path.Combine(_carpeta.Raiz, "demo"));
        EnPantalla(async p =>
        {
            await Hasta(() => p.Vista is IngresoVM);
            var ingreso = (IngresoVM)p.Vista!;
            Assert.True(ingreso.EsDemo);
            Assert.Equal(["Benjamín, Cajero, PIN 1470", "Marta, Dueña, PIN 2580"], ingreso.Personas.Select(x => x.ToString()).Order());
            Assert.Equal("Caja · Bazar Todo Junto", p.TituloVentana);

            // Se puede pasar a otro negocio de prueba y arrepentirse, pero desde ahí no se crea uno real.
            Assert.True(ingreso.PuedeCambiar);
            ingreso.CambiarNegocioCommand.Execute(null);
            Assert.True(((BienvenidaVM)p.Vista!).EnDemostracion);
            ((BienvenidaVM)p.Vista!).VolverCommand.Execute(null);
            Assert.IsType<IngresoVM>(p.Vista);
        }, demo, Rubro.Otro);
    }

    /// <summary>Quien baja la app la abre a secas: primero elige entre probar y usarla, y solo mirar no crea nada.</summary>
    [Fact]
    public void Al_abrirla_sin_datos_ofrece_los_negocios_de_prueba_antes_que_crear_uno()
    {
        var nueva = new CarpetaDatos(Path.Combine(_carpeta.Raiz, "nueva"));
        for (var vez = 0; vez < 2; vez++)
            EnPantalla(async p =>
            {
                await Hasta(() => p.Vista is BienvenidaVM);
                var inicio = (BienvenidaVM)p.Vista!;
                Assert.False(inicio.EnDemostracion);
                Assert.Equal(["Almacén Don Lucho", "Ferretería La Tuerca", "Pescadería Caleta Sur", "El Carrito de la Esquina", "Bazar Todo Junto"], inicio.Negocios.Select(x => x.Nombre));
                inicio.MiNegocioCommand.Execute(null);
                ((AsistenteVM)p.Vista!).VerDemostracionesCommand.Execute(null);
                Assert.IsType<BienvenidaVM>(p.Vista);
                Assert.False(p.Ctx!.N.Usuarios.HayDueno());
            }, nueva);
    }

    [Fact]
    public void Al_volver_a_abrir_se_sigue_en_la_misma_caja()
    {
        using (var n = Nucleo.Abrir(_carpeta, null, 1000))
        {
            var dueno = new Operador(n.Usuarios.Listar().First(u => u.Rol == Rol.Dueno).Id);
            n.Turnos.Cerrar(dueno, n.Turnos.Abierto(1)!.Id, 10_000, null);
            n.Ajustes.GuardarNegocio(dueno, n.Ajustes.Negocio()! with { Capacidades = Capacidades.VariasCajas });
            n.Turnos.AgregarCaja(dueno, "Caja 2");
            n.Turnos.Abrir(dueno, 2, 5000);
        }
        // Sin nada anotado se abre en la que tiene el turno abierto; antes partía en la primera y se veía cerrada.
        EnPantalla(async p =>
        {
            await Entrar(p, Rol.Cajero);
            Assert.Equal((2, true), (p.Ctx!.Caja.Id, p.Ctx.CajaAbierta));
            // La venta a medio hacer se va con la persona: no queda otra igual en la caja anterior.
            ((VenderVM)((TrabajoVM)p.Vista!).Pantalla).Cargar(UnArroz(p), null);
            p.Ctx.Caja = p.Ctx.N.Turnos.Cajas()[0];
            Assert.Null(p.Ctx.N.Ventas.Borrador(2));
            Assert.NotNull(p.Ctx.N.Ventas.Borrador(1));
        });
        EnPantalla(async p =>
        {
            await Hasta(() => p.Vista is IngresoVM);
            Assert.Contains("Caja 2 abierta desde", ((IngresoVM)p.Vista!).EstadoCaja);
            await Entrar(p, Rol.Dueno);
            Assert.Equal(1, p.Ctx!.Caja.Id);
        });
    }

    [Fact]
    public void El_dueno_puede_mostrar_la_ganancia_en_la_sesion_del_cajero() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Cajero);
        var informes = new InformesVM(p);
        informes.Activar();
        Assert.Null(informes.Ganancia);
        var ver = informes.VerGananciaCommand.ExecuteAsync(null);
        await EscribirPin(p);
        await ver;
        Assert.Equal("$0", informes.Ganancia);
    });

    [Fact]
    public void Cada_permiso_se_muestra_y_se_aprueba_aparte() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Cajero);
        var n = p.Ctx!.N;
        var dueno = new Operador(n.Usuarios.Listar().First(u => u.Rol == Rol.Dueno).Id);
        var cliente = n.Clientes.Guardar(dueno, null, "Rosa Ejemplo", null, 100);
        var arroz = n.Catalogo.Buscar(new())[0];
        var carrito = new Carrito { Descuento = new(TipoDescuento.Porcentaje, 50) };
        carrito.Lineas.Add(new LineaCarrito { ProductoId = arroz.Id, Descripcion = arroz.Nombre, PrecioBase = arroz.Precio });
        var solicitud = new SolicitudCobro("a", p.Ctx.Turno!.Id, carrito, [new PagoIngresado(MedioPago.Fiado, 500)], cliente);
        var cobro = p.Pedir(q => n.Ventas.Cobrar(q, solicitud));
        Assert.Contains("50 %", await EscribirPin(p));
        Assert.Contains("límite", await EscribirPin(p));
        Assert.True((await cobro).Bien);
        Assert.Equal(["Descuento alto", "Fiado sobre el límite"], n.Ajustes.Acciones(dueno).Where(a => a.AutorizadoPor == "Dueña").Select(a => a.Accion).Order());
    });

    [Fact]
    public void El_cajero_no_ve_el_costo_y_editar_no_lo_borra() => EnPantalla(async p =>
    {
        await Entrar(p, Rol.Cajero);
        var arroz = p.Ctx!.N.Catalogo.Buscar(new())[0];
        var cuadro = new CuadroProducto(p, arroz);
        Assert.Equal(("", "", false), (cuadro.Costo, cuadro.Margen, cuadro.VeCosto));
        cuadro.Precio = "1200";
        _ = p.Mostrar(cuadro);
        var guardar = cuadro.Aceptar();
        await EscribirPin(p);
        await guardar;
        arroz = p.Ctx.N.Catalogo.PorId(arroz.Id)!;
        Assert.Equal((1200, 700), (arroz.Precio, arroz.Costo));
    });

    [Fact]
    public void Sin_base_ofrece_los_respaldos_aunque_ya_se_haya_abierto_una_vez()
    {
        using (var n = Nucleo.Abrir(_carpeta, null, 1000)) n.Respaldos.Respaldar(MotivoRespaldo.Diario);
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        foreach (var sufijo in new[] { "", "-wal", "-shm" }) File.Delete(_carpeta.Base + sufijo);
        for (var vez = 0; vez < 2; vez++)
            EnPantalla(async p =>
            {
                await Hasta(() => p.Vista is AsistenteVM);
                Assert.True(((AsistenteVM)p.Vista!).HayRespaldos);
            });
    }

    // ---------- Apoyo ----------

    private static Carrito UnArroz(Principal p)
    {
        var arroz = p.Ctx!.N.Catalogo.Buscar(new())[0];
        var carrito = new Carrito();
        carrito.Lineas.Add(new LineaCarrito { ProductoId = arroz.Id, Descripcion = arroz.Nombre, PrecioBase = arroz.Precio });
        return carrito;
    }

    /// <summary>Teclado de mentira: el de verdad no se puede apretar desde una prueba.</summary>
    private sealed class Teclado(bool ctrl) : KeyboardDevice(InputManager.Current), IDisposable
    {
        private readonly HwndSource _origen = new(new HwndSourceParameters("prueba"));
        protected override KeyStates GetKeyStatesFromSystem(Key key) => ctrl && key == Key.LeftCtrl ? KeyStates.Down : KeyStates.None;
        public KeyEventArgs Aprieta(Key tecla) => new(this, _origen, 0, tecla);
        public void Dispose() => _origen.Dispose();
    }

    private static async Task Entrar(Principal p, Rol rol)
    {
        await Hasta(() => p.Vista is IngresoVM);
        p.Entrar(p.Ctx!.N.Usuarios.Listar().First(u => u.Rol == rol));
    }

    private static async Task<string> EscribirPin(Principal p)
    {
        await Hasta(() => p.Cuadro is CuadroPin);
        var pin = (CuadroPin)p.Cuadro!;
        pin.Pin = PinDueno;
        await pin.Aceptar();
        await Hasta(() => p.Cuadro != pin);
        return pin.Explicacion;
    }

    private static async Task Hasta(Func<bool> condicion)
    {
        for (var i = 0; !condicion(); i++)
        {
            Assert.True(i < 1000, "No se llegó a la pantalla esperada.");
            await Task.Delay(10);
        }
    }

    private void EnPantalla(Func<Principal, Task> prueba, CarpetaDatos? carpeta = null, Rubro? demo = null)
    {
        Exception? falla = null;
        var hilo = new Thread(() =>
        {
            SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
            Registro.Iniciar(carpeta ?? _carpeta);
            var p = new Principal(carpeta ?? _carpeta, demo);
            p.Iniciar();
            Correr();
            Dispatcher.Run();
            p.Ctx?.Dispose();

            async void Correr()
            {
                try { await prueba(p); }
                catch (Exception ex) { falla = new InvalidOperationException($"{ex.Message}\nPantalla: {p.Vista?.GetType().Name} {(p.Vista as DanadaVM)?.Motivo}\n{Anotado()}", ex); }
                finally { Dispatcher.CurrentDispatcher.InvokeShutdown(); }
            }
        }) { IsBackground = true };
        string Anotado() => string.Join("\n", Directory.EnumerateFiles((carpeta ?? _carpeta).Registros).Select(File.ReadAllText));
        hilo.SetApartmentState(ApartmentState.STA);
        hilo.Start();
        Assert.True(hilo.Join(TimeSpan.FromSeconds(30)), "La app se quedó pegada.");
        if (falla is not null) throw new InvalidOperationException(falla.Message, falla);
    }
}

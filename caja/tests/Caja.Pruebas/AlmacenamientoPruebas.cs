using System.Diagnostics;
using Caja.Datos;
using Caja.Dominio;
using Microsoft.Data.Sqlite;
using static Caja.Pruebas.NegocioDePrueba;

namespace Caja.Pruebas;

public sealed class UsuariosPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    public void Dispose() => _n.Dispose();

    private void Fallar(int veces) { for (var i = 0; i < veces; i++) Assert.Throws<ReglaException>(() => _n.N.Usuarios.Entrar(_n.Cajero.UsuarioId, "9999")); }

    [Fact]
    public void Se_bloquea_tras_cinco_intentos_y_la_espera_crece()
    {
        Fallar(5);
        Assert.Contains("Demasiados intentos", Assert.Throws<ReglaException>(() => _n.N.Usuarios.Entrar(_n.Cajero.UsuarioId, PinCajero)).Message);
        _n.Reloj.Avanzar(TimeSpan.FromSeconds(61));
        Fallar(1);
        _n.Reloj.Avanzar(TimeSpan.FromMinutes(2)); // ahora son 5 minutos
        Assert.Throws<ReglaException>(() => _n.N.Usuarios.Entrar(_n.Cajero.UsuarioId, PinCajero));
        _n.Reloj.Avanzar(TimeSpan.FromMinutes(4));
        Assert.Equal("Cajero", _n.N.Usuarios.Entrar(_n.Cajero.UsuarioId, PinCajero).Nombre);
        Fallar(4); // al acertar, el contador volvió a cero
        Assert.Equal("Cajero", _n.N.Usuarios.Entrar(_n.Cajero.UsuarioId, PinCajero).Nombre);
    }

    [Fact]
    public void Un_cajero_no_puede_autorizar() =>
        Assert.Throws<ReglaException>(() => _n.N.Usuarios.Autorizar(_n.Cajero, _n.Cajero.UsuarioId, PinCajero, Permiso.Anular));

    [Fact]
    public void Corregir_un_reloj_adelantado_no_deja_a_nadie_bloqueado_por_anos()
    {
        _n.Reloj.Avanzar(TimeSpan.FromDays(900));
        Fallar(6);
        _n.Reloj.Avanzar(TimeSpan.FromDays(-900));
        Assert.Equal("Cajero", _n.N.Usuarios.Entrar(_n.Cajero.UsuarioId, PinCajero).Nombre);
    }

    [Fact]
    public void El_codigo_recupera_el_pin_y_sirve_una_sola_vez()
    {
        Assert.Throws<ReglaException>(() => _n.N.Usuarios.RecuperarDueno(_n.Dueno.UsuarioId, "ABCDE-ABCDE-ABCDE-ABCDE", "3691"));
        Assert.Throws<ReglaException>(() => _n.N.Usuarios.RecuperarDueno(_n.Cajero.UsuarioId, _n.Codigo, "3691"));
        var nuevo = _n.N.Usuarios.RecuperarDueno(_n.Dueno.UsuarioId, _n.Codigo.ToLowerInvariant(), "3691");
        Assert.Equal(Rol.Dueno, _n.N.Usuarios.Entrar(_n.Dueno.UsuarioId, "3691").Rol);
        Assert.Throws<ReglaException>(() => _n.N.Usuarios.RecuperarDueno(_n.Dueno.UsuarioId, _n.Codigo, "1597"));
        _n.N.Usuarios.RecuperarDueno(_n.Dueno.UsuarioId, nuevo, "1597");
    }

    [Fact]
    public void Un_usuario_quitado_pierde_todo_acceso_de_inmediato()
    {
        var t = _n.AbrirCaja();
        var p = _n.Producto();
        _n.N.Usuarios.Desactivar(_n.Dueno, _n.Cajero.UsuarioId);
        Assert.Throws<ReglaException>(() => _n.Vender(t, Con(Linea(p))));
        Assert.Throws<ReglaException>(() => _n.N.Usuarios.Desactivar(_n.Dueno, _n.Dueno.UsuarioId));
    }

    [Fact]
    public void El_cajero_no_llega_a_nada_del_dueno()
    {
        var p = _n.Producto();
        var acciones = new Action<Operador>[]
        {
            q => _n.N.Usuarios.Crear(q, "Otro", Rol.Dueno, "1597"),
            q => _n.N.Usuarios.CambiarPin(q, _n.Dueno.UsuarioId, "1597"),
            q => _n.N.Usuarios.NuevoCodigo(q),
            q => _n.N.Ajustes.Poner(q, ServicioAjustes.DescuentoCajero, "100"),
            q => _n.N.Ajustes.GuardarNegocio(q, _n.N.Ajustes.Negocio()!),
            q => _n.N.Ajustes.Acciones(q),
            q => _n.N.Catalogo.Guardar(q, new DatosProducto { Id = p.Id, Nombre = "x", Precio = 1 }),
            q => _n.N.Catalogo.Quitar(q, p.Id),
            q => _n.N.Importacion.Exportar(q),
            q => _n.N.Respaldos.Recuperar(q, "x"),
            q => _n.N.Respaldos.ElegirSegundaCarpeta(q, null),
            q => _n.N.Turnos.AgregarCaja(q, "x"),
        };
        foreach (var a in acciones) Assert.Throws<FaltaPermisoException>(() => a(_n.Cajero));
        Assert.Throws<ReglaException>(() => _n.N.Ajustes.GuardarNegocio(null, _n.N.Ajustes.Negocio()!));
        Assert.Throws<ReglaException>(() => _n.N.Usuarios.CrearPrimerDueno("Intruso", "1597"));
        // Autorizarse con el id de otro cajero o de sí mismo no sirve.
        Assert.Throws<FaltaPermisoException>(() => _n.N.Catalogo.Quitar(_n.Cajero.Con(_n.Cajero.UsuarioId, Permiso.EditarProductos), p.Id));
        Assert.Throws<FaltaPermisoException>(() => _n.N.Catalogo.Quitar(_n.Cajero with { AutorizadoPor = _n.Dueno.UsuarioId }, p.Id));
    }

    [Fact]
    public void El_pin_no_aparece_en_la_base_ni_en_el_registro()
    {
        var hash = _n.N.Bd.Leer(cn => cn.Consultar("SELECT * FROM usuarios", f => (Hash: f.Bytes("pin_hash"), Sal: f.Bytes("pin_sal"))));
        Assert.All(hash, h => Assert.Equal((32, 16), (h.Hash.Length, h.Sal.Length)));
        Assert.True(ClaveGuardada.IteracionesActuales >= 600_000);
        Assert.DoesNotContain(_n.N.Ajustes.Acciones(_n.Dueno), a => a.Detalle.Contains(PinDueno) || a.Detalle.Contains(_n.Codigo));
    }
}

public sealed class AlmacenamientoPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    public void Dispose() => _n.Dispose();

    [Fact]
    public void Usa_wal_full_y_claves_foraneas()
    {
        _n.N.Bd.Leer(cn =>
        {
            Assert.Equal("wal", cn.Escalar<string>("PRAGMA journal_mode"));
            Assert.Equal(2, cn.Escalar<int>("PRAGMA synchronous"));
            Assert.Equal(0, cn.Escalar<int>("PRAGMA trusted_schema"));
            Assert.Equal(10_000, cn.Escalar<int>("PRAGMA busy_timeout"));
            Assert.Equal(1, cn.Escalar<int>("PRAGMA foreign_keys"));
            return true;
        });
        Assert.Throws<SqliteException>(() => _n.N.Bd.Escribir(cn => cn.Ejecutar("INSERT INTO pagos (venta_id, medio, monto, recibido, vuelto) VALUES (999, 'Efectivo', 1, 1, 0)")));
    }

    [Fact]
    public void Solo_una_instancia_por_carpeta()
    {
        using var uno = CandadoInstancia.Tomar(_n.Carpeta);
        Assert.NotNull(uno);
        Assert.Null(CandadoInstancia.Tomar(_n.Carpeta));
        uno.Dispose();
        using var dos = CandadoInstancia.Tomar(_n.Carpeta);
        Assert.NotNull(dos);
    }

    [Fact]
    public void Matar_el_programa_mientras_vende_no_deja_ventas_a_medias()
    {
        _n.Producto(stock: 1_000_00);
        _n.AbrirCaja();
        _n.N.Dispose();
        for (var vuelta = 0; vuelta < 3; vuelta++)
        {
            using var proceso = Process.Start(new ProcessStartInfo(Path.Combine(AppContext.BaseDirectory, "Caja.Corte.exe"), _n.Carpeta.Raiz)
            {
                RedirectStandardOutput = true,
                CreateNoWindow = true,
                Environment = { ["DOTNET_ROOT"] = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(typeof(object).Assembly.Location)!, "..", "..", "..")) },
            })!;
            Assert.Equal("vendiendo", proceso.StandardOutput.ReadLine());
            Thread.Sleep(700 + vuelta * 137);
            proceso.Kill();
            proceso.WaitForExit();
        }
        using var n = Nucleo.Abrir(_n.Carpeta, _n.Reloj, 1000);
        Assert.True(n.Ventas.Buscar(new FiltroVentas()).Count > 0);
        _n.ExigirCuadratura();
        Assert.Equal(_n.Contar("ventas") * 40, _n.Contar("venta_lineas"));
        Assert.NotNull(n.Turnos.Abierto(1)); // el corte no cierra la caja
    }

    [Fact]
    public void Una_migracion_respalda_antes_y_si_falla_no_cambia_nada()
    {
        _n.Vender(_n.AbrirCaja(), Con(Linea(_n.Producto())));
        _n.N.Dispose();
        var respaldada = 0;
        void Respaldar(BaseDatos bd) { respaldada++; ServicioRespaldos.RespaldarAntesDeMigrar(bd, _n.Carpeta); }

        Migracion[] mala = [.. Esquema.Migraciones, new(Esquema.VersionActual + 1, "Con error", "ALTER TABLE ventas ADD COLUMN x TEXT; CREATE TABLE ventas (a);")];
        Assert.Throws<SqliteException>(() => BaseDatos.Abrir(_n.Carpeta.Base, _n.Reloj, Respaldar, mala));
        Migracion[] buena = [.. Esquema.Migraciones, new(Esquema.VersionActual + 1, "Nota", "ALTER TABLE ventas ADD COLUMN x TEXT;")];
        using (var bd = BaseDatos.Abrir(_n.Carpeta.Base, _n.Reloj, Respaldar, buena))
        {
            Assert.Equal(Esquema.VersionActual + 1, bd.Leer(cn => cn.Escalar<int>("PRAGMA user_version")));
            Assert.Equal(1, bd.Leer(cn => cn.Escalar<int>("SELECT count(x IS NULL) FROM ventas")));
        }
        Assert.Equal(2, respaldada);
        Assert.Contains(ServicioRespaldos.ListarEn(_n.Carpeta), r => r.Motivo == MotivoRespaldo.AntesDeActualizar);
        // El programa anterior no abre datos de una versión más nueva.
        Assert.Contains("versión más nueva", Assert.Throws<BaseInutilizableException>(() => BaseDatos.Abrir(_n.Carpeta.Base, _n.Reloj)).Message);
    }

    [Fact]
    public async Task Abrir_mientras_la_base_esta_ocupada_espera_en_vez_de_darla_por_danada()
    {
        var ruta = _n.Carpeta.Base;
        _n.N.Dispose();
        SqliteConnection.ClearAllPools();
        using var otra = new SqliteConnection($"Data Source={ruta};Pooling=False");
        otra.Open();
        // Reserva exclusiva, como la que toma SQLite al cerrar la última conexión.
        Sql("PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE;");
        var abrir = Task.Run(() => Nucleo.Abrir(_n.Carpeta, _n.Reloj, 1000));
        await Task.Delay(600);
        Assert.False(abrir.IsCompleted);
        Sql("COMMIT;");
        otra.Close();
        using var n = await abrir;
        Assert.NotEmpty(n.Usuarios.Listar());

        void Sql(string texto) { using var c = otra.CreateCommand(); c.CommandText = texto; c.ExecuteNonQuery(); }
    }

    [Fact]
    public async Task Cerrar_espera_el_respaldo_en_curso()
    {
        Directory.CreateDirectory(_n.Carpeta.Respaldos);
        var respaldo = Task.Run(() => _n.N.Respaldos.Respaldar(MotivoRespaldo.Manual));
        while (!respaldo.IsCompleted && !Parciales().Any()) await Task.Yield();
        _n.N.Dispose();
        Assert.Empty(Parciales());
        Assert.True(File.Exists((await respaldo).Ruta));

        IEnumerable<string> Parciales() => Directory.EnumerateFiles(_n.Carpeta.Respaldos, "*.parcial");
    }

    [Fact]
    public void Respaldar_y_recuperar_vuelve_al_momento_del_respaldo()
    {
        var t = _n.AbrirCaja();
        var p = _n.Producto();
        _n.Vender(t, Con(Linea(p)));
        var respaldo = _n.N.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta;
        _n.Reloj.Avanzar(TimeSpan.FromMinutes(5));
        _n.Vender(t, Con(Linea(p)));
        Assert.Equal(1, ServicioRespaldos.Examinar(respaldo).Ventas);

        _n.N.Respaldos.Recuperar(_n.Dueno, respaldo);
        Assert.Equal((1, 9000), (_n.Contar("ventas"), _n.Stock(p)));
        Assert.Contains(_n.N.Respaldos.Listar(), r => r.Motivo == MotivoRespaldo.AntesDeRecuperar && ServicioRespaldos.Examinar(r.Ruta).Ventas == 2);
        Assert.Equal(2, _n.Vender(t, Con(Linea(p))).Numero);
        _n.ExigirCuadratura();
    }

    [Fact]
    public async Task Respaldar_con_ventas_en_curso_entrega_una_copia_sana()
    {
        var t = _n.AbrirCaja();
        var p = _n.Producto(stock: 1000);
        using var fin = new CancellationTokenSource();
        var vendiendo = Task.Run(() => { while (!fin.IsCancellationRequested) _n.Vender(t, Con(Linea(p))); });
        for (var i = 0; i < 5; i++)
        {
            _n.Reloj.Avanzar(TimeSpan.FromSeconds(1));
            ServicioRespaldos.Examinar(_n.N.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta);
        }
        await fin.CancelAsync();
        await vendiendo;
        _n.ExigirCuadratura();
    }

    [Fact]
    public void Rechaza_respaldos_danados_ajenos_o_manipulados()
    {
        _n.Vender(_n.AbrirCaja(), Con(Linea(_n.Producto())));
        string Copia(string nombre)
        {
            _n.Reloj.Avanzar(TimeSpan.FromSeconds(1));
            var destino = Path.Combine(_n.Carpeta.Raiz, nombre);
            File.Copy(_n.N.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta, destino);
            return destino;
        }
        void Sql(string ruta, string sql)
        {
            using var cn = new SqliteConnection($"Data Source={ruta};Pooling=False");
            cn.Open();
            cn.Ejecutar(sql);
        }

        var danado = Copia("danado.db");
        using (var f = File.OpenWrite(danado)) { f.Position = f.Length / 2; f.Write(new byte[8192]); }
        var ajeno = Path.Combine(_n.Carpeta.Raiz, "ajeno.db");
        Sql(ajeno, "CREATE TABLE x (y)");
        var trampa = Copia("trampa.db");
        Sql(trampa, "CREATE TRIGGER espia AFTER INSERT ON ventas BEGIN UPDATE productos SET precio = 1; END");
        var texto = Path.Combine(_n.Carpeta.Raiz, "foto.db");
        File.WriteAllText(texto, new string('x', 5000));

        foreach (var ruta in new[] { danado, ajeno, trampa, texto })
        {
            Assert.Throws<BaseInutilizableException>(() => ServicioRespaldos.Examinar(ruta));
            Assert.Throws<BaseInutilizableException>(() => _n.N.Respaldos.Recuperar(_n.Dueno, ruta));
        }
        Assert.False(File.Exists(Path.Combine(_n.Carpeta.Raiz, "recuperando.db")));
        _n.ExigirCuadratura();
    }

    [Theory]
    [InlineData(0, 40_000)] // ni siquiera se reconoce como base
    [InlineData(100, 3000)] // falla al conectar
    [InlineData(4096, 40_000)] // falla al revisar
    public void Con_la_base_danada_se_recupera_el_respaldo_y_se_guarda_lo_danado(int desde, int cuanto)
    {
        _n.Vender(_n.AbrirCaja(), Con(Linea(_n.Producto())));
        var respaldo = _n.N.Respaldos.Respaldar(MotivoRespaldo.Diario).Ruta;
        _n.N.Dispose();
        using (var f = File.OpenWrite(_n.Carpeta.Base)) { f.Position = desde; f.Write(new byte[cuanto]); }
        Assert.Throws<BaseInutilizableException>(() => Nucleo.Abrir(_n.Carpeta, _n.Reloj, 1000));

        using (File.Open(_n.Carpeta.Base, FileMode.Open, FileAccess.Read, FileShare.Read)) // otro programa lo tiene tomado
            Assert.ThrowsAny<IOException>(() => ServicioRespaldos.RecuperarSinBase(_n.Carpeta, respaldo, _n.Reloj));
        Assert.True(File.Exists(_n.Carpeta.Base));
        Assert.Empty(Directory.GetDirectories(_n.Carpeta.Raiz, "apartados_*"));
        Assert.True(ServicioRespaldos.PinDeDuenoEnRespaldo(respaldo, _n.Dueno.UsuarioId, PinDueno));
        Assert.False(ServicioRespaldos.PinDeDuenoEnRespaldo(respaldo, _n.Dueno.UsuarioId, "0000"));
        ServicioRespaldos.RecuperarSinBase(_n.Carpeta, respaldo, _n.Reloj);
        using var n = Nucleo.Abrir(_n.Carpeta, _n.Reloj, 1000);
        Assert.Single(n.Ventas.Buscar(new FiltroVentas()));
        Assert.Single(Directory.GetDirectories(_n.Carpeta.Raiz, "apartados_*"));
    }

    [Fact]
    public void La_segunda_carpeta_recibe_copia_y_si_falta_solo_avisa()
    {
        var segunda = Path.Combine(Path.GetTempPath(), "caja-pruebas", "pendrive-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(segunda);
        File.WriteAllText(Path.Combine(segunda, "tesis.db"), "no tocar");
        Assert.Throws<ReglaException>(() => _n.N.Respaldos.ElegirSegundaCarpeta(_n.Dueno, _n.Carpeta.Respaldos));
        _n.N.Respaldos.ElegirSegundaCarpeta(_n.Dueno, segunda);
        Assert.Null(_n.N.Respaldos.Respaldar(MotivoRespaldo.Diario).AvisoSegundaCarpeta);
        Assert.Equal(2, Directory.GetFiles(segunda).Length);
        Directory.Delete(segunda, true);
        var r = _n.N.Respaldos.Respaldar(MotivoRespaldo.Cierre);
        Assert.True(File.Exists(r.Ruta));
        Assert.Contains("pendrive", r.AvisoSegundaCarpeta);
    }

    [Fact]
    public void La_rotacion_guarda_dias_y_meses_y_no_toca_archivos_ajenos()
    {
        var carpeta = Path.Combine(_n.Carpeta.Raiz, "rotar");
        Directory.CreateDirectory(carpeta);
        var hoy = new DateTime(2026, 12, 21, 20, 0, 0);
        for (var d = 0; d < 400; d++)
            foreach (var hora in new[] { 0, 5 })
                File.WriteAllText(Path.Combine(carpeta, $"caja_aaaaaaaa_{hoy.AddDays(-d).AddHours(-hora):yyyy-MM-dd_HHmmss}_Diario.db"), "");
        File.WriteAllText(Path.Combine(carpeta, "caja_bbbbbbbb_2020-01-01_100000_Diario.db"), "otro negocio");
        File.WriteAllText(Path.Combine(carpeta, "caja_mis fotos.db"), "ajeno");
        ServicioRespaldos.Rotar(carpeta, "aaaaaaaa", hoy);
        var quedan = Directory.GetFiles(carpeta).Select(Path.GetFileName).ToList();
        Assert.Contains("caja_bbbbbbbb_2020-01-01_100000_Diario.db", quedan);
        Assert.Contains("caja_mis fotos.db", quedan);
        Assert.InRange(quedan.Count - 2, 40, 45); // 30 días + 2 repetidos recientes + 11 meses
        Assert.Contains("caja_aaaaaaaa_2026-12-21_150000_Diario.db", quedan);
    }

    [Theory]
    [InlineData(-4000)] // pila agotada: el computador volvió a 2015
    [InlineData(1500)] // alguien adelantó la fecha
    public void Con_el_reloj_malo_no_se_pierde_ningun_respaldo_bueno(int dias)
    {
        var buenos = new List<string>();
        for (var i = 0; i < 5; i++) { buenos.Add(_n.N.Respaldos.Respaldar(MotivoRespaldo.Diario).Ruta); _n.Reloj.Avanzar(TimeSpan.FromDays(1)); }
        _n.Reloj.Avanzar(TimeSpan.FromDays(dias));
        for (var i = 0; i < 3; i++) { buenos.Add(_n.N.Respaldos.Respaldar(MotivoRespaldo.Diario).Ruta); _n.Reloj.Avanzar(TimeSpan.FromDays(1)); }
        _n.Reloj.Avanzar(TimeSpan.FromDays(-dias));
        buenos.Add(_n.N.Respaldos.Respaldar(MotivoRespaldo.Diario).Ruta);
        Assert.All(buenos, r => Assert.True(File.Exists(r), Path.GetFileName(r)));
    }

    [Fact]
    public void Avisa_si_el_reloj_quedo_atrasado()
    {
        _n.Vender(_n.AbrirCaja(), Con(Linea(_n.Producto())));
        Assert.Null(_n.N.AvisoReloj());
        _n.Reloj.Avanzar(TimeSpan.FromDays(-30));
        Assert.Contains("Corrige la fecha", _n.N.AvisoReloj());
    }

    [Fact]
    public void Una_copia_cortada_no_deja_restos()
    {
        var segunda = Path.Combine(_n.Carpeta.Raiz + "-usb");
        Directory.CreateDirectory(segunda);
        var id = _n.N.Ajustes.Identificador();
        File.WriteAllText(Path.Combine(segunda, $"caja_{id}_2026-12-01_100000_Diario.db.parcial"), "a medias");
        File.WriteAllText(Path.Combine(segunda, "caja_bbbbbbbb_2026-12-01_100000_Diario.db.parcial"), "otro negocio");
        _n.N.Respaldos.ElegirSegundaCarpeta(_n.Dueno, segunda);
        _n.N.Respaldos.Respaldar(MotivoRespaldo.Diario);
        Assert.Equal("caja_bbbbbbbb_2026-12-01_100000_Diario.db.parcial", Path.GetFileName(Assert.Single(Directory.GetFiles(segunda, "*.parcial"))));
        Directory.Delete(segunda, true);
    }

    [Fact]
    public void Un_trigger_con_nombre_parecido_a_los_internos_se_detecta()
    {
        var ruta = _n.N.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta;
        using (var cn = new SqliteConnection($"Data Source={ruta};Pooling=False"))
        {
            cn.Open();
            using var orden = cn.CreateCommand();
            orden.CommandText = "CREATE TRIGGER sqlitexespia AFTER INSERT ON ventas BEGIN UPDATE productos SET precio = 1; END";
            orden.ExecuteNonQuery();
        }
        Assert.Contains("modificado", Assert.Throws<BaseInutilizableException>(() => ServicioRespaldos.Examinar(ruta)).Message);
    }

    [Fact]
    public void Recuperar_no_cambia_la_segunda_carpeta_de_este_computador()
    {
        var segunda = _n.Carpeta.Raiz + "-usb";
        Directory.CreateDirectory(segunda);
        _n.N.Respaldos.ElegirSegundaCarpeta(_n.Dueno, segunda);
        var ruta = _n.N.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta;
        _n.N.Respaldos.ElegirSegundaCarpeta(_n.Dueno, null);
        _n.N.Respaldos.Recuperar(_n.Dueno, ruta);
        Assert.Equal("", _n.N.Ajustes.Obtener(ServicioAjustes.RutaSegundoRespaldo) ?? "");
        Directory.Delete(segunda, true);
    }

    [Fact]
    public void Avisa_poco_espacio_y_explica_las_fallas()
    {
        Assert.Contains("50 MB", ServicioRespaldos.AvisoEspacio(_n.Carpeta, 50L * 1024 * 1024));
        Assert.Null(ServicioRespaldos.AvisoEspacio(_n.Carpeta, 5L * 1024 * 1024 * 1024));
        Assert.Contains("espacio en el disco", FallaAlmacenamiento.Explicar(new SqliteException("lleno", 13)));
    }

    [Fact]
    public void Con_el_disco_lleno_la_venta_se_deshace_completa()
    {
        var t = _n.AbrirCaja();
        var p = _n.Producto();
        var relleno = Con([.. Enumerable.Range(0, 300).Select(i => new LineaCarrito { ProductoId = p.Id, Descripcion = p.Nombre, PrecioBase = p.Precio, Nota = new string('x', 80) })]);
        // SQLite se comporta igual que con el disco lleno cuando la base llega a su máximo de páginas.
        var ex = Assert.Throws<SqliteException>(() => _n.N.Bd.Escribir(cn =>
        {
            cn.Ejecutar($"PRAGMA max_page_count = {cn.Escalar<long>("PRAGMA page_count")}");
            for (var i = 0; i < 2000; i++) cn.Ejecutar("INSERT INTO ventas_espera (nombre, fecha, carrito, usuario_id) VALUES ('x', 0, $c, 1)", ("c", new string('y', 2000)));
        }));
        Assert.Equal(13, ex.SqliteErrorCode);
        Assert.Empty(_n.N.Ventas.EnEspera());
        SqliteConnection.ClearAllPools(); // el tope de páginas era de esa conexión
        _n.Vender(t, relleno);
        _n.ExigirCuadratura();
    }

    [Fact]
    public void La_practica_nunca_toca_el_negocio_ni_se_puede_recuperar_como_real()
    {
        _n.Vender(_n.AbrirCaja(), Con(Linea(_n.Producto())));
        var antes = _n.Contar("ventas");
        var (practica, usuario) = Nucleo.AbrirPractica(_n.Carpeta, Rubro.ComidaRapida, Rubros.Iniciales(Rubro.ComidaRapida), _n.Reloj);
        string copia;
        using (practica)
        {
            Assert.True(practica.EsPractica);
            var q = new Operador(usuario.Id);
            var turno = practica.Turnos.Abrir(q, 1, 1000);
            var p = practica.Catalogo.Buscar(new("bebida en lata"))[0];
            practica.Ventas.Cobrar(q, new SolicitudCobro("p", turno.Id, Con(Linea(p)), [new(MedioPago.Efectivo, 2000)]));
            copia = practica.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta;
        }
        Assert.Equal(antes, _n.Contar("ventas"));
        Assert.Contains("práctica", Assert.Throws<BaseInutilizableException>(() => _n.N.Respaldos.Recuperar(_n.Dueno, copia)).Message);
    }

    [Fact]
    public void La_demostracion_cuadra()
    {
        var carpeta = new CarpetaDatos(Path.Combine(_n.Carpeta.Raiz, "demo"));
        Demostracion.Crear(carpeta, Rubro.Almacen, 5);
        using var n = Nucleo.Abrir(carpeta);
        Assert.InRange(n.Ventas.Buscar(new FiltroVentas(Limite: 500)).Count, 25, 100);
    }
}

using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Caja.Datos;
using Caja.Dominio;
using static Caja.Pruebas.NegocioDePrueba;

namespace Caja.Pruebas;

/// <summary>Los PIN de la entrada son solo de los datos ficticios. En un negocio real no aparecen nunca.</summary>
public sealed class PerfilesDemoPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    private readonly CarpetaDatos _demo = new(Path.Combine(Path.GetTempPath(), "caja-pruebas", Guid.NewGuid().ToString("N")));

    public void Dispose()
    {
        _n.Dispose();
        try { Directory.Delete(_demo.Raiz, true); } catch (IOException) { }
    }

    [Fact]
    public void En_un_negocio_real_nunca_hay_perfiles_de_demostracion()
    {
        // Mismos nombres y los mismos PIN de la demostración: aun así no se muestran.
        _n.N.Usuarios.Crear(_n.Dueno, "Marta", Rol.Dueno, Demostracion.PinDueno);
        _n.N.Usuarios.Crear(_n.Dueno, "Benjamín", Rol.Cajero, Demostracion.PinCajero);
        Semillas.Sembrar(_n.N, _n.Dueno, Rubro.Almacen);
        SinPerfiles(_n.N);

        _n.N.Usuarios.CambiarPin(_n.Dueno, _n.Cajero.UsuarioId, Demostracion.PinCajero);
        _n.N.Usuarios.RecuperarDueno(_n.Dueno.UsuarioId, _n.Codigo, Demostracion.PinDueno);
        SinPerfiles(_n.N);

        var (practica, _) = Nucleo.AbrirPractica(_n.Carpeta, Rubro.Almacen, Capacidades.Ninguna);
        using (practica) SinPerfiles(practica);
        using var otra = Nucleo.Abrir(_n.Carpeta, _n.Reloj, 1000);
        SinPerfiles(otra);

        static void SinPerfiles(Nucleo n)
        {
            Assert.Empty(n.Usuarios.PerfilesDemo());
            Assert.False(n.Usuarios.EsDemostracion());
        }
    }

    [Fact]
    public void La_demostracion_muestra_el_pin_que_sirve_y_deja_de_mostrarlo_al_cambiarlo()
    {
        Demostracion.Crear(_demo, Rubro.Almacen, 3);
        using var n = Nucleo.Abrir(_demo);
        var perfiles = n.Usuarios.PerfilesDemo();
        Assert.Equal([("Benjamín", "Cajero", "1470"), ("Marta", "Dueña", "2580")],
            perfiles.Select(p => (n.Usuarios.Entrar(p.UsuarioId, p.Pin).Nombre, p.Rol, p.Pin)).Order());

        var marta = new Operador(perfiles.Single(p => p.Rol == "Dueña").UsuarioId);
        n.Usuarios.CambiarPin(marta, marta.UsuarioId, "9182");
        Assert.Equal("Cajero", Assert.Single(n.Usuarios.PerfilesDemo()).Rol);
        // Una persona agregada después elige su propio PIN: no se muestra.
        n.Usuarios.Crear(marta, "Otro cajero", Rol.Cajero, "3344");
        Assert.Single(n.Usuarios.PerfilesDemo());
        n.Usuarios.Desactivar(marta, n.Usuarios.PerfilesDemo()[0].UsuarioId);
        Assert.Empty(n.Usuarios.PerfilesDemo());
        Assert.True(n.Usuarios.EsDemostracion());
    }

    [Fact]
    public void Un_respaldo_de_la_demostracion_no_entra_a_un_negocio_real_ni_al_reves()
    {
        Demostracion.Crear(_demo, Rubro.Otro, 1);
        var ficticio = ServicioRespaldos.ListarEn(_demo)[0].Ruta;
        var real = _n.N.Respaldos.Respaldar(MotivoRespaldo.Manual).Ruta;
        Assert.True(ServicioRespaldos.Examinar(ficticio).EsDemostracion);
        Assert.False(ServicioRespaldos.Examinar(real).EsDemostracion);

        Assert.Contains("demostración", Assert.Throws<ReglaException>(() => _n.N.Respaldos.Recuperar(_n.Dueno, ficticio)).Message);
        Assert.Equal("Negocio de prueba", _n.N.Ajustes.Negocio()!.Nombre);
        var vacia = new CarpetaDatos(Path.Combine(_demo.Raiz, "vacia"));
        Assert.Throws<ReglaException>(() => ServicioRespaldos.RecuperarSinBase(vacia, ficticio, _n.Reloj));
        Assert.Empty(Directory.GetFiles(vacia.Raiz));

        using var n = Nucleo.Abrir(_demo);
        var marta = new Operador(n.Usuarios.Listar().First(u => u.Rol == Rol.Dueno).Id);
        Assert.Contains("negocio real", Assert.Throws<ReglaException>(() => n.Respaldos.Recuperar(marta, real)).Message);
        n.Respaldos.Recuperar(marta, ficticio); // lo suyo sí
        Assert.Equal(2, n.Usuarios.PerfilesDemo().Count);
    }

    [Fact]
    public void La_demostracion_no_tapa_un_negocio_que_perdio_su_base()
    {
        _n.N.Respaldos.Respaldar(MotivoRespaldo.Manual);
        _n.N.Dispose();
        foreach (var sufijo in new[] { "", "-wal", "-shm" }) File.Delete(_n.Carpeta.Base + sufijo);
        Assert.Throws<ReglaException>(() => Demostracion.Crear(_n.Carpeta, Rubro.Otro, 1));
        Assert.False(File.Exists(_n.Carpeta.Base));
    }

    /// <summary>Las ventas ficticias cambian con el día de la semana: ninguna partida puede chocar con una regla.</summary>
    [Fact]
    public void La_demostracion_se_arma_cualquier_dia_de_la_semana()
    {
        var lunes = new DateTime(2026, 12, 21);
        Parallel.For(0, 7, new ParallelOptions { MaxDegreeOfParallelism = 2 }, i =>
            Demostracion.Crear(new CarpetaDatos(Path.Combine(_demo.Raiz, $"dia{i}")), (Rubro)(i % 5), fecha: lunes.AddDays(-i)));
    }

    [Fact]
    public void Una_demostracion_cortada_a_la_mitad_se_arma_de_nuevo()
    {
        var medias = new CarpetaDatos(Path.Combine(_demo.Raiz, ".caja-demo-preparando"));
        File.WriteAllText(medias.Base, "a medias");
        Demostracion.Crear(_demo, Rubro.Ferreteria, 2);
        Assert.False(Directory.Exists(Path.Combine(_demo.Raiz, ".caja-demo-preparando")));
        Assert.NotEmpty(ServicioRespaldos.ListarEn(_demo));
        using var n = Nucleo.Abrir(_demo);
        Assert.Equal("Ferretería La Tuerca", n.Ajustes.Negocio()!.Nombre);
        Assert.Throws<ReglaException>(() => Demostracion.Crear(_demo, Rubro.Almacen));
    }
}

public sealed class CarpetasPruebas : IDisposable
{
    private readonly string _local = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "caja-pruebas", Guid.NewGuid().ToString("N"))).FullName;
    public void Dispose() => Directory.Delete(_local, true);

    private string Nueva => Path.Combine(_local, "Caja");
    private string Anterior => Path.Combine(_local, "Caja de Barrio");

    private static void Poner(string carpeta, string archivo)
    {
        var ruta = Path.Combine(carpeta, archivo);
        Directory.CreateDirectory(Path.GetDirectoryName(ruta)!);
        File.WriteAllText(ruta, "datos");
    }

    [Fact]
    public void Quien_ya_tenia_datos_con_el_nombre_anterior_los_sigue_usando()
    {
        Assert.Equal(Nueva, CarpetaDatos.DelUsuario(_local));
        Directory.CreateDirectory(Anterior);
        Assert.Equal(Nueva, CarpetaDatos.DelUsuario(_local));
        Poner(Anterior, "caja.db");
        Assert.Equal(Anterior, CarpetaDatos.DelUsuario(_local));
        Assert.Equal("datos", File.ReadAllText(Path.Combine(Anterior, "caja.db")));
        // Abrir la app y cerrarla en el primer uso deja una base sin dueño: no puede esconder el negocio.
        Nucleo.Abrir(new CarpetaDatos(Nueva), null, 1000).Dispose();
        Assert.Equal(Anterior, CarpetaDatos.DelUsuario(_local));
        Assert.Contains(Anterior, new CarpetaDatos(Nueva).AvisoDosCarpetas());
        using (var n = Nucleo.Abrir(new CarpetaDatos(Nueva), null, 1000)) n.Usuarios.CrearPrimerDueno("Dueña", PinDueno);
        Assert.Equal(Nueva, CarpetaDatos.DelUsuario(_local));
    }

    /// <summary>Si perdió la base pero quedan respaldos, hay que ofrecérselos: partir de cero en otra carpeta los escondería.</summary>
    [Fact]
    public void Los_respaldos_solos_tambien_cuentan_como_datos()
    {
        Poner(Anterior, Path.Combine("respaldos", "caja_c06f4e16_2026-12-21_210000_Cierre.db"));
        Assert.Equal(Anterior, CarpetaDatos.DelUsuario(_local));
    }

    [Fact]
    public void Cada_rubro_tiene_una_sola_carpeta_de_demostracion_fuera_de_appdata()
    {
        var carpetas = Enum.GetValues<Rubro>().Select(CarpetaDatos.DeDemostracion).ToList();
        Assert.Equal(carpetas.Count, carpetas.Distinct().Count());
        Assert.All(carpetas, c => Assert.DoesNotContain("AppData", c));
    }
}

/// <summary>Cerrar la app con la caja abierta no la cierra: el turno es de la caja, no de la persona ni de la sesión.</summary>
public sealed class CajaAbiertaPruebas : IDisposable
{
    private readonly NegocioDePrueba _n = new();
    public void Dispose() => _n.Dispose();

    [Fact]
    public void Sigue_abierta_al_volver_a_entrar_con_la_misma_persona_y_con_otra()
    {
        var turno = _n.AbrirCaja();
        _n.Vender(turno, Con(Linea(_n.Producto())));
        _n.N.Dispose();
        foreach (var (id, pin) in new[] { (_n.Cajero.UsuarioId, PinCajero), (_n.Dueno.UsuarioId, PinDueno) })
        {
            using var n = Nucleo.Abrir(_n.Carpeta, _n.Reloj, 1000);
            var quien = new Operador(n.Usuarios.Entrar(id, pin).Id);
            Assert.Equal(turno.Id, n.Turnos.Abierto(1)!.Id);
            Assert.Equal(turno.Id, Assert.Single(n.Turnos.Abiertos()).Id);
            Assert.Contains("ya está abierta", Assert.Throws<ReglaException>(() => n.Turnos.Abrir(quien, 1, 0)).Message);
        }
    }
}

/// <summary>En muchos notebooks las teclas F apagan el wifi, el brillo o el sonido.</summary>
public sealed class TeclasPruebas
{
    [Fact]
    public void Nada_depende_de_una_tecla_f()
    {
        var raiz = Path.GetFullPath(Path.Combine(Aqui(), "..", "..", "..", "src", "Caja.Escritorio"));
        var usos = Directory.EnumerateFiles(raiz, "*.*", SearchOption.AllDirectories)
            .Where(a => Path.GetExtension(a) is ".cs" or ".xaml" && !Regex.IsMatch(a, @"[\\/](obj|bin)[\\/]") && Path.GetFileName(a) != "Pdf.cs") // el PDF llama F1 y F2 a sus letras
            .SelectMany(a => Regex.Matches(File.ReadAllText(a), @"\bF([1-9]|1[0-2])\b.*").Select(m => $"{Path.GetFileName(a)}: {m.Value.Trim()}")).ToList();
        // Queda solo F1, la ayuda de siempre en Windows, junto a su alternativa Ctrl + H.
        Assert.All(usos, u => Assert.Contains("F1", u));
        Assert.Contains(usos, u => u.Contains("Key.H"));
        Assert.All(usos, u => Assert.StartsWith("Trabajo.cs", u));

        static string Aqui([CallerFilePath] string ruta = "") => ruta;
    }
}

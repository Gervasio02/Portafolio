using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace BodegaNet.Pruebas;

/// <summary>La demo pública: nadie puede dañar lo que ven los demás.</summary>
public sealed class EspaciosPruebas(FabricaDemo fabrica) : IClassFixture<FabricaDemo>
{
    [Fact]
    public async Task LosCambiosDeUnVisitanteNoLosVeOtro()
    {
        var uno = Navegador.Nuevo(fabrica);
        var otro = Navegador.Nuevo(fabrica);
        await uno.InvitadoAsync();
        await otro.InvitadoAsync();

        var creado = await uno.Cliente.PostAsJsonAsync("/api/productos",
            new { sku = "SOLO-UNO", nombre = "Solo lo ve quien lo creó", unidad = "un", stockMinimo = 0 });
        Assert.Equal(HttpStatusCode.Created, creado.StatusCode);

        Assert.Contains("SOLO-UNO", await uno.HtmlAsync("/Productos"));
        Assert.DoesNotContain("SOLO-UNO", await otro.HtmlAsync("/Productos"));
    }

    [Fact]
    public async Task LaCuentaDeAdministradorPublicadaTambienAbreUnaCopiaPrivada()
    {
        var uno = Navegador.Nuevo(fabrica);
        var otro = Navegador.Nuevo(fabrica);
        Assert.Equal(HttpStatusCode.OK, (await uno.EntrarAsync("admin@bodeganet.test", "Admin.Demo2026")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await otro.EntrarAsync("admin@bodeganet.test", "Admin.Demo2026")).StatusCode);

        var cambio = await uno.EnviarAsync("/Bodegas/Editar/1", null,
            ("Datos.Codigo", "CEN"), ("Datos.Nombre", "Bodega vandalizada"), ("Datos.Comuna", "Rancagua"), ("Datos.Activa", "true"));
        Assert.Equal(HttpStatusCode.Redirect, cambio.StatusCode);

        Assert.Contains("Bodega vandalizada", await uno.HtmlAsync("/Bodegas"));
        Assert.DoesNotContain("Bodega vandalizada", await otro.HtmlAsync("/Bodegas"));
    }

    [Fact]
    public async Task ElIngresoMuestraLosTresUsuariosYCadaUnoAbreSuRol()
    {
        var ingreso = await Navegador.Nuevo(fabrica).HtmlAsync("/Login");
        foreach (var perfil in PerfilesDemo.Todos)
        {
            Assert.Contains(perfil.Correo, ingreso);
            Assert.Contains(perfil.Clave, ingreso);

            var conBoton = Navegador.Nuevo(fabrica);
            await conBoton.EnviarAsync("/Login", "/Login?handler=Invitado", ("rol", perfil.Rol));
            Assert.Contains($"data-rol=\"{perfil.Rol}\"", await conBoton.HtmlAsync("/"));
            Assert.Contains(perfil.Correo, await conBoton.HtmlAsync("/Cuenta"));

            var conClave = Navegador.Nuevo(fabrica);
            await conClave.EnviarAsync("/Login", null, ("Datos.Correo", perfil.Correo), ("Datos.Clave", perfil.Clave));
            Assert.Contains($"data-rol=\"{perfil.Rol}\"", await conClave.HtmlAsync("/"));
        }

        Assert.Equal(3, PerfilesDemo.Todos.Select(p => p.Rol).Distinct().Count());
    }

    [Fact]
    public async Task SinElegirRolSeEntraComoAdministradorDeLaCopia()
    {
        var n = Navegador.Nuevo(fabrica);

        await n.InvitadoAsync();

        var inicio = await n.HtmlAsync("/");
        Assert.Contains("valor del inventario", inicio);
        Assert.Contains("data-rol=\"Administrador\"", inicio);
    }

    [Fact]
    public void ElModoCompartidaYaNoArranca()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["BODEGANET_MODO"] = "compartida" }).Build();

        Assert.Contains("se retiró", Assert.Throws<InvalidOperationException>(() => config.Modo()).Message);
    }

    [Fact]
    public async Task UnRolInventadoNoEntra()
    {
        var n = Navegador.Nuevo(fabrica);

        await n.EnviarAsync("/Login", "/Login?handler=Invitado", ("rol", "Dueño"));

        Assert.Equal(HttpStatusCode.Redirect, (await n.VerAsync("/")).StatusCode);
    }

    [Fact]
    public async Task UnPerfilNuncaAbreUnRolDistintoDelQueDice()
    {
        var n = Navegador.Nuevo(fabrica);
        await n.PerfilDesdeElIngresoAsync(Roles.Administrador);
        var ascenso = await n.EnviarAsync("/Administracion/Usuarios/Editar/2", null,
            ("Datos.Nombre", "Bruno Bodeguero"), ("Datos.Rol", Roles.Administrador), ("Datos.Activo", "true"));
        Assert.Equal(HttpStatusCode.Redirect, ascenso.StatusCode);

        await n.PerfilAsync(Roles.Bodeguero);

        var inicio = await n.HtmlAsync("/");
        Assert.Contains("ya no está activo con ese rol", inicio);
        Assert.Contains("Ana Administradora", inicio);
    }

    [Fact]
    public async Task CambiarDePerfilConservaLaCopiaYAplicaLosPermisosDelRol()
    {
        var n = Navegador.Nuevo(fabrica);
        await n.InvitadoAsync();
        await n.Cliente.PostAsJsonAsync("/api/productos", new { sku = "PERFIL-1", nombre = "Creado como admin", unidad = "un", stockMinimo = 0 });

        await n.PerfilAsync(Roles.Consulta);

        Assert.Contains("PERFIL-1", await n.HtmlAsync("/Productos"));
        var prohibido = await n.Cliente.PostAsJsonAsync("/api/movimientos/salida", new { productoId = 1, bodegaId = 1, cantidad = 1 });
        Assert.Equal(HttpStatusCode.Forbidden, prohibido.StatusCode);
        Assert.StartsWith("/AccesoDenegado", (await n.VerAsync("/Administracion")).Headers.Location!.PathAndQuery);
    }

    [Fact]
    public async Task CambiarDePerfilSinLaCookieAuxiliarNoGastaOtraCopia()
    {
        var cliente = fabrica.CreateClient(new() { AllowAutoRedirect = false, HandleCookies = false });
        static string Galletas(HttpResponseMessage r, params string[] nombres) => string.Join("; ",
            r.Headers.GetValues("Set-Cookie").Select(c => c.Split(';')[0]).Where(c => nombres.Any(n => c.StartsWith(n, StringComparison.Ordinal))));

        var entrada = await cliente.PostAsJsonAsync("/api/sesion", new { correo = "admin@bodeganet.test", clave = "Admin.Demo2026" });
        cliente.DefaultRequestHeaders.Add("Cookie", Galletas(entrada, "bodeganet.sesion"));
        var creado = await cliente.PostAsJsonAsync("/api/productos", new { sku = "SIGUE-AQUI", nombre = "Misma copia", unidad = "un", stockMinimo = 0 });
        Assert.Equal(HttpStatusCode.Created, creado.StatusCode);

        var inicio = await cliente.GetAsync("/");
        var token = Navegador.Token().Match(await inicio.Content.ReadAsStringAsync()).Groups[1].Value;
        cliente.DefaultRequestHeaders.Remove("Cookie");
        cliente.DefaultRequestHeaders.Add("Cookie", Galletas(entrada, "bodeganet.sesion") + "; " + Galletas(inicio, ".AspNetCore.Antiforgery"));
        var cambio = await cliente.PostAsync("/Practica?handler=Perfil", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["rol"] = Roles.Consulta,
            ["__RequestVerificationToken"] = token,
        }));
        Assert.Equal("/", cambio.Headers.Location!.ToString());

        cliente.DefaultRequestHeaders.Remove("Cookie");
        cliente.DefaultRequestHeaders.Add("Cookie", Galletas(cambio, "bodeganet.sesion"));
        Assert.Contains("SIGUE-AQUI", await cliente.GetStringAsync("/Productos"));
    }

    [Fact]
    public async Task UnaCuentaCreadaEnLaPracticaEntraDesdeElMismoNavegador()
    {
        var n = Navegador.Nuevo(fabrica);
        await n.InvitadoAsync();
        var creada = await n.EnviarAsync("/Administracion/Usuarios/Nuevo", null,
            ("Datos.Nombre", "Diego Despacho"), ("Datos.Correo", "Diego@Empresa.test"), ("Datos.Rol", Roles.Bodeguero), ("Datos.Clave", "Clave.De.Diego"));
        Assert.Equal(HttpStatusCode.Redirect, creada.StatusCode);
        await n.EnviarAsync("/", "/Salir");

        Assert.Equal(HttpStatusCode.OK, (await n.EntrarAsync("diego@empresa.test", "Clave.De.Diego")).StatusCode);
        Assert.Contains("Diego Despacho", await n.HtmlAsync("/"));

        // En otro navegador esa cuenta no existe.
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await Navegador.Nuevo(fabrica).EntrarAsync("diego@empresa.test", "Clave.De.Diego")).StatusCode);
    }

    [Fact]
    public async Task EmpezarDeNuevoDescartaLosCambios()
    {
        var n = Navegador.Nuevo(fabrica);
        await n.InvitadoAsync();
        await n.Cliente.PostAsJsonAsync("/api/productos", new { sku = "BORRAR-1", nombre = "Se descarta", unidad = "un", stockMinimo = 0 });

        var respuesta = await n.EnviarAsync("/Practica", "/Practica?handler=Reiniciar");

        Assert.Equal(HttpStatusCode.Redirect, respuesta.StatusCode);
        Assert.DoesNotContain("BORRAR-1", await n.HtmlAsync("/Productos"));
    }

    [Fact]
    public async Task ElMontoEscritoComoEnChileSeInterpretaBien()
    {
        var n = Navegador.Nuevo(fabrica);
        await n.InvitadoAsync();

        var respuesta = await n.EnviarAsync("/Movimientos/Entrada", null,
            ("Datos.ProductoId", "1"), ("Datos.BodegaId", "1"), ("Datos.Cantidad", "10"), ("Datos.CostoUnitario", "1.250,50"));
        Assert.Equal(HttpStatusCode.Redirect, respuesta.StatusCode);

        var kardex = await n.Cliente.GetFromJsonAsync<JsonElement>("/api/kardex?productoId=1&bodegaId=1");
        Assert.Equal(1250.50m, kardex.EnumerateArray().Last().GetProperty("costoUnitario").GetDecimal());
    }

    [Fact]
    public async Task ElConteoCalculaLaDiferenciaYRechazaUnSaldoQueCambio()
    {
        var n = Navegador.Nuevo(fabrica);
        await n.InvitadoAsync();
        var saldo = (await n.Cliente.GetFromJsonAsync<JsonElement>("/api/kardex?productoId=1&bodegaId=1"))
            .EnumerateArray().Last().GetProperty("saldoCantidad").GetInt32();
        (string, string)[] Conteo(int contado, int visto) =>
        [
            ("Datos.ProductoId", "1"), ("Datos.BodegaId", "1"), ("Datos.Contado", $"{contado}"),
            ("Datos.SaldoVisto", $"{visto}"), ("Datos.Motivo", "Cajas dañadas"),
        ];

        var viejo = await n.EnviarAsync("/Movimientos/Ajuste", null, Conteo(saldo - 5, saldo + 1));
        Assert.Equal(HttpStatusCode.OK, viejo.StatusCode);
        Assert.Contains("Mientras contabas, el saldo cambió", await viejo.Content.ReadAsStringAsync());

        var bueno = await n.EnviarAsync("/Movimientos/Ajuste", null, Conteo(saldo - 5, saldo));
        Assert.Equal(HttpStatusCode.Redirect, bueno.StatusCode);
        var ultimo = (await n.Cliente.GetFromJsonAsync<JsonElement>("/api/kardex?productoId=1&bodegaId=1")).EnumerateArray().Last();
        Assert.Equal(-5, ultimo.GetProperty("cantidad").GetInt32());
        Assert.Equal(saldo - 5, ultimo.GetProperty("saldoCantidad").GetInt32());
    }

    [Fact]
    public async Task LosIntentosDeAccesoTienenLimite()
    {
        using var limitada = ConLimite(3, out _);
        using var cliente = limitada.CreateClient();
        for (var i = 0; i < 3; i++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized,
                (await cliente.PostAsJsonAsync("/api/sesion", new { correo = "admin@bodeganet.test", clave = "x" })).StatusCode);
        }

        var frenado = await cliente.PostAsJsonAsync("/api/sesion", new { correo = "admin@bodeganet.test", clave = "x" });
        Assert.Equal(HttpStatusCode.TooManyRequests, frenado.StatusCode);
        Assert.Contains("Espera cinco minutos", await frenado.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await cliente.GetAsync("/Login")).StatusCode);
    }

    [Fact]
    public async Task UnaCuentaPublicaAbiertaEnLaBasePrincipalSeCierraAlArrancar()
    {
        using var primera = ConLimite(0, out var carpeta);
        await using (var alcance = primera.Services.CreateAsyncScope())
        {
            await alcance.ServiceProvider.GetRequiredService<ServicioUsuarios>()
                .CrearAsync("Ana", "admin@bodeganet.test", Roles.Administrador, "Admin.Demo2026");
        }

        using var segunda = primera.WithWebHostBuilder(b => b.UseSetting("SQLITE_RUTA", Path.Combine(carpeta, "limite.db")));
        await using var revision = segunda.Services.CreateAsyncScope();
        var cuenta = await revision.ServiceProvider.GetRequiredService<BodegaDbContext>().Usuarios.SingleAsync();
        Assert.False(cuenta.Activo);
    }

    [Fact]
    public async Task EmpezarDeNuevoTieneLimite()
    {
        using var limitada = ConLimite(3, out var carpeta);
        var n = new Navegador(limitada.CreateClient(new() { AllowAutoRedirect = false }));
        await n.InvitadoAsync();
        for (var i = 0; i < 2; i++)
        {
            Assert.Equal(HttpStatusCode.Redirect, (await n.EnviarAsync("/Practica", "/Practica?handler=Reiniciar")).StatusCode);
        }

        string[] Copias() => [.. Directory.GetFiles(Path.Combine(carpeta, "espacios"), "*.db").Order()];
        var antes = Copias();
        var frenado = await n.EnviarAsync("/Practica", "/Practica?handler=Reiniciar");

        Assert.Equal(HttpStatusCode.TooManyRequests, frenado.StatusCode);
        Assert.Contains("esperar cinco minutos", await frenado.Content.ReadAsStringAsync());
        Assert.Equal(antes, Copias());
        Assert.Equal(HttpStatusCode.OK, (await n.VerAsync("/")).StatusCode);
    }

    private WebApplicationFactory<Program> ConLimite(int limite, out string carpeta)
    {
        var propia = Path.Combine(Path.GetTempPath(), "bodeganet-pruebas", Guid.NewGuid().ToString("N"));
        carpeta = propia;
        return fabrica.WithWebHostBuilder(b => b
            .UseSetting("BODEGANET_LIMITE_ACCESO", limite.ToString(CultureInfo.InvariantCulture))
            .UseSetting("SQLITE_RUTA", Path.Combine(propia, "limite.db")));
    }
}

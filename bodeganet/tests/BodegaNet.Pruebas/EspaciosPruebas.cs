using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BodegaNet.Dominio;
using Microsoft.AspNetCore.Hosting;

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
        using var limitada = fabrica.WithWebHostBuilder(b => b
            .UseSetting("BODEGANET_LIMITE_ACCESO", "3")
            .UseSetting("SQLITE_RUTA", Path.Combine(Path.GetTempPath(), "bodeganet-pruebas", Guid.NewGuid().ToString("N"), "limite.db")));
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
}

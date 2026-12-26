using System.Net;
using System.Net.Http.Json;
using BodegaNet.Dominio;

namespace BodegaNet.Pruebas;

/// <summary>Cuentas, roles y registro de actividad sobre la base principal (SQLite o PostgreSQL).</summary>
public sealed class AdministracionPruebas(FabricaEmpresa fabrica) : IClassFixture<FabricaEmpresa>
{
    private async Task<Navegador> AdminAsync()
    {
        var n = Navegador.Nuevo(fabrica);
        Assert.Equal(HttpStatusCode.OK, (await n.EntrarAsync(FabricaEmpresa.Correo, FabricaEmpresa.Clave)).StatusCode);
        return n;
    }

    /// <summary>Crea una cuenta y devuelve su identificador.</summary>
    private static async Task<int> CrearAsync(Navegador admin, string correo, string rol)
    {
        var respuesta = await admin.EnviarAsync("/Administracion/Usuarios/Nuevo", null,
            ("Datos.Nombre", "Persona " + correo), ("Datos.Correo", correo), ("Datos.Rol", rol), ("Datos.Clave", "Clave.Inicial.1"));
        Assert.Equal(HttpStatusCode.Redirect, respuesta.StatusCode);
        var html = await admin.HtmlAsync("/Administracion/Usuarios");
        var enlace = System.Text.RegularExpressions.Regex.Match(html[html.IndexOf(correo + "</td>", StringComparison.Ordinal)..], @"Usuarios/Editar/(\d+)");
        return int.Parse(enlace.Groups[1].Value);
    }

    [Fact]
    public async Task EnModoEmpresaNoHayInvitadoNiCuentasDeDemo()
    {
        var n = Navegador.Nuevo(fabrica);
        var ingreso = await n.HtmlAsync("/Login");
        Assert.DoesNotContain("Entrar como", ingreso);
        Assert.DoesNotContain("Demo2026", ingreso);
        Assert.Equal(HttpStatusCode.Unauthorized, (await n.EntrarAsync("admin@bodeganet.test", "Admin.Demo2026")).StatusCode);

        await n.InvitadoAsync();
        Assert.Equal(HttpStatusCode.Redirect, (await n.VerAsync("/")).StatusCode);
        foreach (var rol in Roles.Todos)
        {
            await n.EnviarAsync("/Login", "/Login?handler=Invitado", ("rol", rol));
            Assert.Equal(HttpStatusCode.Redirect, (await n.VerAsync("/")).StatusCode);
        }
    }

    [Theory]
    [InlineData(Roles.Bodeguero)]
    [InlineData(Roles.Consulta)]
    public async Task SoloElAdministradorEntraALasPaginasDeAdministracion(string rol)
    {
        var admin = await AdminAsync();
        var correo = $"paginas-{rol.ToLowerInvariant()}@empresa.test";
        var id = await CrearAsync(admin, correo, rol);
        var n = Navegador.Nuevo(fabrica);
        await n.EntrarAsync(correo, "Clave.Inicial.1");

        foreach (var ruta in new[]
        {
            "/Administracion", "/Administracion/Usuarios", "/Administracion/Usuarios/Nuevo", $"/Administracion/Usuarios/Editar/{id}",
            "/Administracion/Actividad", "/Administracion/Actividad?handler=Csv", "/Productos/Editar", "/Bodegas/Nueva", "/Bodegas/Editar/1",
        })
        {
            Assert.Equal(HttpStatusCode.OK, (await admin.VerAsync(ruta.Replace("/Bodegas/Editar/1", "/Bodegas"))).StatusCode);
            var respuesta = await n.VerAsync(ruta);
            Assert.True(respuesta.Headers.Location?.PathAndQuery.StartsWith("/AccesoDenegado", StringComparison.Ordinal), $"{rol} entró a {ruta}");
        }

        // Tampoco basta con enviar el formulario directamente, con un token válido de otra página.
        var intento = await n.EnviarAsync("/", $"/Administracion/Usuarios/Editar/{id}",
            ("Datos.Nombre", "Ascenso"), ("Datos.Rol", Roles.Administrador), ("Datos.Activo", "true"));
        Assert.StartsWith("/AccesoDenegado", intento.Headers.Location!.PathAndQuery);
        Assert.Equal(rol != Roles.Consulta, (await n.VerAsync("/Movimientos/Salida")).StatusCode == HttpStatusCode.OK);
    }

    [Fact]
    public async Task QuitarElAccesoCierraLaSesionAbiertaDeInmediato()
    {
        var admin = await AdminAsync();
        var id = await CrearAsync(admin, "sale@empresa.test", Roles.Bodeguero);
        var n = Navegador.Nuevo(fabrica);
        await n.EntrarAsync("sale@empresa.test", "Clave.Inicial.1");
        Assert.Equal(HttpStatusCode.OK, (await n.VerAsync("/")).StatusCode);

        await admin.EnviarAsync($"/Administracion/Usuarios/Editar/{id}", null,
            ("Datos.Nombre", "Ya no trabaja aquí"), ("Datos.Rol", Roles.Bodeguero), ("Datos.Activo", "false"));

        Assert.Contains("motivo=cuenta", (await n.VerAsync("/")).Headers.Location!.PathAndQuery);
        Assert.Equal(HttpStatusCode.Unauthorized, (await n.EntrarAsync("sale@empresa.test", "Clave.Inicial.1")).StatusCode);
    }

    [Fact]
    public async Task BajarElRolQuitaLosPermisosSinEsperarQueVenzaLaCookie()
    {
        var admin = await AdminAsync();
        var id = await CrearAsync(admin, "baja@empresa.test", Roles.Bodeguero);
        var n = Navegador.Nuevo(fabrica);
        await n.EntrarAsync("baja@empresa.test", "Clave.Inicial.1");

        await admin.EnviarAsync($"/Administracion/Usuarios/Editar/{id}", null,
            ("Datos.Nombre", "Solo mira"), ("Datos.Rol", Roles.Consulta), ("Datos.Activo", "true"));

        var respuesta = await n.Cliente.PostAsJsonAsync("/api/movimientos/salida", new { productoId = 1, bodegaId = 1, cantidad = 1 });
        Assert.Equal(HttpStatusCode.Unauthorized, respuesta.StatusCode);
    }

    [Fact]
    public async Task NadieSeQuitaSuPropioAccesoNiSeAceptanDatosInvalidos()
    {
        var admin = await AdminAsync();
        var respuesta = await admin.EnviarAsync("/Administracion/Usuarios/Editar/1", null,
            ("Datos.Nombre", "Administrador"), ("Datos.Rol", Roles.Consulta), ("Datos.Activo", "true"));
        Assert.Contains("No puedes cambiar tu propio rol", await respuesta.Content.ReadAsStringAsync());

        var debil = await admin.EnviarAsync("/Administracion/Usuarios/Nuevo", null,
            ("Datos.Nombre", "Alguien"), ("Datos.Correo", "sin-arroba"), ("Datos.Rol", "Dios"), ("Datos.Clave", "corta"));
        Assert.Equal(HttpStatusCode.OK, debil.StatusCode);
        Assert.Contains("Escribe un correo válido", await debil.Content.ReadAsStringAsync());

        await CrearAsync(admin, "unica@empresa.test", Roles.Consulta);
        var repetida = await admin.EnviarAsync("/Administracion/Usuarios/Nuevo", null,
            ("Datos.Nombre", "Otra"), ("Datos.Correo", "UNICA@empresa.test"), ("Datos.Rol", Roles.Consulta), ("Datos.Clave", "Clave.Inicial.1"));
        Assert.Contains("Ya hay una cuenta con unica@empresa.test", await repetida.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task CambiarLaClavePropiaCierraLasOtrasSesiones()
    {
        var admin = await AdminAsync();
        await CrearAsync(admin, "clave@empresa.test", Roles.Bodeguero);
        var oficina = Navegador.Nuevo(fabrica);
        var telefono = Navegador.Nuevo(fabrica);
        await oficina.EntrarAsync("clave@empresa.test", "Clave.Inicial.1");
        await telefono.EntrarAsync("clave@empresa.test", "Clave.Inicial.1");

        var mala = await oficina.EnviarAsync("/Cuenta", null,
            ("Datos.Actual", "no es"), ("Datos.Nueva", "Clave.Nueva.22"), ("Datos.Repetida", "Clave.Nueva.22"));
        Assert.Contains("La clave actual no coincide", await mala.Content.ReadAsStringAsync());
        await oficina.EnviarAsync("/Cuenta", null,
            ("Datos.Actual", "Clave.Inicial.1"), ("Datos.Nueva", "Clave.Nueva.22"), ("Datos.Repetida", "Clave.Nueva.22"));

        Assert.Equal(HttpStatusCode.OK, (await oficina.VerAsync("/")).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await telefono.VerAsync("/")).StatusCode);
    }

    [Fact]
    public async Task LaActividadRegistraQuienCambioQueSinGuardarClaves()
    {
        var admin = await AdminAsync();
        await CrearAsync(admin, "rastro@empresa.test", Roles.Consulta);
        await Navegador.Nuevo(fabrica).EntrarAsync("rastro@empresa.test", "equivocada");

        var csv = await admin.HtmlAsync("/Administracion/Actividad?handler=Csv");

        Assert.Contains("(rastro@empresa.test) con rol Consulta", csv);
        Assert.Contains("Intento de acceso con una clave incorrecta", csv);
        Assert.DoesNotContain("Clave.Inicial.1", csv);
        Assert.DoesNotContain("equivocada", csv);
    }

    [Fact]
    public async Task LosErroresTienenUnaPaginaQueLosExplica()
    {
        var admin = await AdminAsync();
        var perdida = await admin.VerAsync("/no-existe");
        Assert.Equal(HttpStatusCode.NotFound, perdida.StatusCode);
        Assert.Contains("No encontramos esa página", await perdida.Content.ReadAsStringAsync());

        var sinToken = await admin.Cliente.PostAsync("/Bodegas/Nueva", new FormUrlEncodedContent([]));
        Assert.Equal(HttpStatusCode.BadRequest, sinToken.StatusCode);
        Assert.Contains("El formulario venció", await sinToken.Content.ReadAsStringAsync());

        var api = await admin.VerAsync("/api/no-existe");
        Assert.Equal("application/problem+json", api.Content.Headers.ContentType!.MediaType);
    }

    [Fact]
    public async Task OtroSitioNoPuedeEscribirConLaCookieDeSesion()
    {
        var admin = await AdminAsync();
        using var solicitud = new HttpRequestMessage(HttpMethod.Post, "/api/productos")
        {
            Content = JsonContent.Create(new { sku = "AJENO-1", nombre = "Desde otro sitio", unidad = "un", stockMinimo = 0 }),
        };
        solicitud.Headers.Add("Sec-Fetch-Site", "cross-site");

        var respuesta = await admin.Cliente.SendAsync(solicitud);
        Assert.Equal(HttpStatusCode.Forbidden, respuesta.StatusCode);
        Assert.Contains("viene de otro sitio", await respuesta.Content.ReadAsStringAsync());
        Assert.DoesNotContain("AJENO-1", await admin.HtmlAsync("/Productos"));
    }
}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using BodegaNet.Dominio;
using BodegaNet.Servicios;

namespace BodegaNet.Pruebas;

/// <summary>La guía avanza con lo que el servidor confirma y señala controles que existen.</summary>
public sealed partial class GuiaPruebas(FabricaDemo fabrica) : IClassFixture<FabricaDemo>
{
    private static readonly string[] Hechos = ["entrada", "salida", "traslado", "conteo", "cuenta"];

    [GeneratedRegex("data-copia=\"([0-9A-F]{12})\"")]
    private static partial Regex Copia();

    private async Task<Navegador> EntrarAsync(string rol)
    {
        var n = Navegador.Nuevo(fabrica);
        Assert.Equal(HttpStatusCode.Redirect, (await n.PerfilDesdeElIngresoAsync(rol)).StatusCode);
        return n;
    }

    [Fact]
    public void CadaRolTieneUnaFaenaDeCuatroASietePasosCompletos()
    {
        foreach (var perfil in PerfilesDemo.Todos)
        {
            Assert.InRange(perfil.Pasos.Count, 4, 7);
            Assert.All(perfil.Pasos, p =>
            {
                Assert.All(new[] { p.Titulo, p.Haz, p.Porque, p.Ir, p.IrTexto }, t => Assert.False(string.IsNullOrWhiteSpace(t)));
                Assert.True(p.Hecho is null || Hechos.Contains(p.Hecho));
            });
        }
    }

    [Theory]
    [InlineData(Roles.Administrador)]
    [InlineData(Roles.Bodeguero)]
    [InlineData(Roles.Consulta)]
    public async Task LaGuiaSoloLlevaAPaginasDelRolYSenalaControlesQueExisten(string rol)
    {
        var n = await EntrarAsync(rol);
        foreach (var paso in PerfilesDemo.De(rol)!.Pasos)
        {
            Assert.Equal(HttpStatusCode.OK, (await n.VerAsync(paso.Ir)).StatusCode);
            foreach (var lugar in paso.Lugares)
            {
                // El kardex solo tiene controles con un producto elegido.
                var html = await n.HtmlAsync(lugar.Ruta == "/Kardex" ? "/Kardex?productoId=5" : lugar.Ruta);
                foreach (var objetivo in lugar.Objetivos)
                {
                    if (objetivo.StartsWith('#'))
                    {
                        Assert.Contains($"id=\"{objetivo[1..]}\"", html);
                    }
                    else if (objetivo.StartsWith('['))
                    {
                        Assert.Contains(objetivo.Trim('[', ']').Replace('\'', '"'), html);
                    }
                }
            }
        }
    }

    [Fact]
    public async Task CadaFaenaGuardadaSeConfirmaUnaSolaVez()
    {
        var n = await EntrarAsync(Roles.Administrador);
        var saldo = (await n.Cliente.GetFromJsonAsync<JsonElement>("/api/kardex?productoId=5&bodegaId=1"))
            .EnumerateArray().Last().GetProperty("saldoCantidad").GetInt32();
        var faenas = new (string Hecho, string Ruta, (string, string)[] Campos)[]
        {
            ("entrada", "/Movimientos/Entrada", [("Datos.ProductoId", "5"), ("Datos.BodegaId", "1"), ("Datos.Cantidad", "10"), ("Datos.CostoUnitario", "8.000")]),
            ("salida", "/Movimientos/Salida", [("Datos.ProductoId", "5"), ("Datos.BodegaId", "1"), ("Datos.Cantidad", "2")]),
            ("traslado", "/Movimientos/Transferencia", [("Datos.ProductoId", "5"), ("Datos.OrigenId", "1"), ("Datos.DestinoId", "2"), ("Datos.Cantidad", "3")]),
            ("conteo", "/Movimientos/Ajuste", [("Datos.ProductoId", "5"), ("Datos.BodegaId", "1"), ("Datos.Contado", $"{saldo + 4}"), ("Datos.SaldoVisto", $"{saldo + 5}"), ("Datos.Motivo", "Una caja rota")]),
            ("cuenta", "/Administracion/Usuarios/Nuevo", [("Datos.Nombre", "Diego Despacho"), ("Datos.Correo", "diego@empresa.test"), ("Datos.Rol", Roles.Bodeguero), ("Datos.Clave", "Clave.De.Diego")]),
        };

        foreach (var (hecho, ruta, campos) in faenas)
        {
            Assert.Contains("data-hecho=\"\"", await n.HtmlAsync(ruta));
            var guardado = await n.EnviarAsync(ruta, null, campos);
            Assert.Equal(HttpStatusCode.Redirect, guardado.StatusCode);
            var destino = guardado.Headers.Location!.ToString();
            Assert.Contains($"data-hecho=\"{hecho}\"", await n.HtmlAsync(destino));
            Assert.Contains("data-hecho=\"\"", await n.HtmlAsync(destino));
        }
    }

    [Fact]
    public async Task UnaFaenaRechazadaNoAvanzaLaGuia()
    {
        var n = await EntrarAsync(Roles.Bodeguero);

        var respuesta = await n.EnviarAsync("/Movimientos/Salida", null,
            ("Datos.ProductoId", "5"), ("Datos.BodegaId", "1"), ("Datos.Cantidad", "99999"));

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        Assert.Contains("data-hecho=\"\"", await respuesta.Content.ReadAsStringAsync());
        Assert.Contains("data-hecho=\"\"", await n.HtmlAsync("/"));
    }

    [Fact]
    public async Task ElAvanceSeSeparaPorCopiaSinMostrarSuIdentificador()
    {
        var uno = await EntrarAsync(Roles.Bodeguero);
        var otro = await EntrarAsync(Roles.Bodeguero);
        var marca = Copia().Match(await uno.HtmlAsync("/")).Groups[1].Value;

        Assert.NotEmpty(marca);
        Assert.Equal(marca, Copia().Match(await uno.HtmlAsync("/Kardex")).Groups[1].Value);
        Assert.NotEqual(marca, Copia().Match(await otro.HtmlAsync("/")).Groups[1].Value);

        await uno.EnviarAsync("/Practica", "/Practica?handler=Reiniciar");
        Assert.NotEqual(marca, Copia().Match(await uno.HtmlAsync("/")).Groups[1].Value);
    }

    [Fact]
    public async Task ElEjemploDeLaPortadaCoincideConLosDatosDeLaDemo()
    {
        var portada = await Navegador.Nuevo(fabrica).HtmlAsync("/Login");
        Assert.Contains("La planilla dice que quedan 19 cascos", portada);

        var n = await EntrarAsync(Roles.Consulta);
        var alertas = await n.HtmlAsync("/Alertas");
        Assert.Contains("SEG-002", alertas);
        Assert.Contains("Hay 14 de 15", alertas);
        var movimientos = await n.HtmlAsync("/Movimientos?productoId=5");
        Assert.Contains("Guía de despacho 7304", movimientos);
        Assert.Contains("Guía de despacho 7404", movimientos);
    }

    [Fact]
    public async Task ElRackTieneUnaTablaEquivalente()
    {
        var n = await EntrarAsync(Roles.Consulta);

        var rack = await n.HtmlAsync("/");
        var tabla = await n.HtmlAsync("/?vista=tabla");

        Assert.Contains("class=\"rack\"", rack);
        Assert.DoesNotContain("class=\"rack\"", tabla);
        foreach (var sku in new[] { "LIM-001", "SEG-002", "ELE-001" })
        {
            Assert.Contains(sku, rack);
            Assert.Contains(sku, tabla);
        }

        // Quien solo consulta no ve botones para recibir.
        Assert.DoesNotContain("data-recibir", rack);
        Assert.DoesNotContain("data-recibir", tabla);
    }
}

/// <summary>En una instalación de empresa no hay guía, portada de ejemplo ni claves públicas.</summary>
public sealed class GuiaEnEmpresaPruebas(FabricaBodegaNet fabrica) : IClassFixture<FabricaBodegaNet>
{
    [Fact]
    public async Task LaEmpresaNoVeNadaDeLaDemo()
    {
        var n = Navegador.Nuevo(fabrica);
        var ingreso = await n.HtmlAsync("/Login");
        Assert.DoesNotContain("La planilla dice", ingreso);
        Assert.All(PerfilesDemo.Todos, p => Assert.DoesNotContain(p.Clave, ingreso));

        await n.EntrarAsync("bodega@empresa.test", FabricaBodegaNet.ClaveComun);
        var inicio = await n.HtmlAsync("/");
        Assert.Contains("class=\"rack\"", inicio);
        Assert.DoesNotContain("id=\"guia\"", inicio);
        Assert.DoesNotContain("guia.js", inicio);
    }
}

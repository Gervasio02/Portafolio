using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Modernizador.Comparador;
using Modernizador.Cuotas;
using Modernizador.Web;
using Modernizador.Web.Datos;

namespace Modernizador.Pruebas;

/// <summary>La página completa, sin navegador. <see cref="Limites"/> solo sirve para ubicar el ensamblado de la web.</summary>
public sealed class PruebasDeLaWeb(PruebasDeLaWeb.Sitio sitio) : IClassFixture<PruebasDeLaWeb.Sitio>
{
    public sealed class Sitio : WebApplicationFactory<Limites>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder) =>
            builder.UseEnvironment("Production").UseSetting("Limites:CalculosPorMinuto", "0");
    }

    private readonly HttpClient _cliente = sitio.CreateClient(new() { BaseAddress = new("https://localhost") });

    private Motores Motores => sitio.Services.GetRequiredService<Motores>();

    private CasosDeLaPagina Casos => sitio.Services.GetRequiredService<CasosDeLaPagina>();

    private static string Carpeta([System.Runtime.CompilerServices.CallerFilePath] string archivo = "") => Path.Combine(Path.GetDirectoryName(archivo)!, "..");

    [Theory]
    [InlineData("/", "Solo se cambia la pieza roja")]
    [InlineData("/comparar", "Las 6 cuotas calzan en todo")]
    [InlineData("/comparar?ejemplo=no-existe", "Las 6 cuotas calzan en todo")]
    [InlineData("/comparar?ejemplo=monto-cero", "El antiguo lo calcula, el nuevo lo rechaza")]
    [InlineData("/comparar?ejemplo=tasa-alta", "El antiguo lo calcula, el nuevo lo rechaza")]
    [InlineData("/comparar?cuotas=0", "Los dos lo rechazan")]
    [InlineData("/comparar?cuotas=1", "La cuota calza en todo")]
    [InlineData("/romper", "Rompe la migración a propósito")]
    [InlineData("/romper?error=no-existe&caso=nada", "Rompe la migración a propósito")]
    [InlineData("/romper?error=fin-de-mes&caso=nada", "En todo el crédito se pagan 1.574 de más.")]
    [InlineData("/gradual", "Todo sigue como siempre")]
    [InlineData("/gradual?quien=ambos", "Los dos responden lo mismo")]
    [InlineData("/gradual?quien=ambos&falla=fin-de-mes", "2 créditos no calzan y ningún cliente lo notó")]
    [InlineData("/gradual?quien=nuevo", "El nuevo ya está al mando")]
    [InlineData("/gradual?quien=nuevo&falla=fin-de-mes", "2 clientes recibieron una tabla equivocada")]
    [InlineData("/diagnostico", "24 reglas que nadie había escrito")]
    [InlineData("/bitacora", "Quién propuso, quién decidió y qué lo prueba")]
    public async Task Cada_lamina_responde(string ruta, string texto)
    {
        var respuesta = await _cliente.GetAsync(ruta);
        var html = await respuesta.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.OK, respuesta.StatusCode);
        Assert.Contains(texto, Regex.Replace(html, @"\s+", " "));
        Assert.Contains("créditos ficticios", html);
        // La política de seguridad bloquea estilos y scripts dentro del HTML.
        Assert.DoesNotMatch(@"<[^>]+\sstyle=|<style|<script(?![^>]*\ssrc=)|<[^>]+\son\w+=", html);
    }

    [Theory]
    [InlineData("cuotas=49", "cuotas")]
    [InlineData("cuotas=99999999999999999999", "cuotas")]
    [InlineData("cuotas=6,5", "cuotas")]
    [InlineData("monto=10.000.001", "monto")]
    [InlineData("monto=-1", "monto")]
    [InlineData("monto=1e9", "monto")]
    [InlineData("tasa=201", "tasa")]
    [InlineData("gracia=-1", "gracia")]
    [InlineData("entrega=1999-12-31", "entrega")]
    [InlineData("primera=mañana", "primera")]
    [InlineData("tipo=otro", "tipo")]
    public async Task Lo_que_pasa_los_topes_no_se_calcula(string consulta, string campo)
    {
        var respuesta = await _cliente.GetAsync("/comparar?" + consulta);
        var html = await respuesta.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.BadRequest, respuesta.StatusCode);
        Assert.Contains("Falta corregir 1 dato", html);
        Assert.Contains($"id=\"error-{campo}\"", html);
        Assert.DoesNotContain("data-hojas", html);
    }

    [Fact]
    public async Task Lo_escrito_vuelve_como_texto_y_no_como_html()
    {
        var html = await _cliente.GetStringAsync("/romper?error=%3Cscript%3Ealert(1)%3C/script%3E&caso=%3Cb%3E");
        Assert.DoesNotContain("alert(1)", html);

        html = await (await _cliente.GetAsync("/comparar?monto=%22%3E%3Cscript%3Ealert(1)%3C/script%3E")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("<script>alert", html);
        Assert.Contains("&lt;script&gt;alert(1)", html);
    }

    [Theory]
    [InlineData("1.000.000", 1000000)]
    [InlineData("1000000", 1000000)]
    [InlineData("1.234,5", 1234.5)]
    [InlineData("1234.5", 1234.5)]
    [InlineData("0,25", 0.25)]
    public async Task Acepta_los_montos_como_se_escriben_en_Chile(string escrito, decimal monto)
    {
        var html = await _cliente.GetStringAsync("/comparar?monto=" + escrito);
        Assert.Contains(Textos.Credito(Ejemplos.Base with { Monto = monto }), html);
    }

    [Fact]
    public async Task Los_ejemplos_muestran_lo_que_dice_su_nota()
    {
        async Task<(Resultado Antiguo, Resultado Nuevo)> Calcular(string id)
        {
            var credito = Ejemplos.Lista.Single(ejemplo => ejemplo.Id == id).Credito;
            return ((await Motores.Antiguo(credito, default)).Resultado, Motores.Nuevo(credito).Resultado);
        }

        foreach (var id in new[] { "seis-cuotas", "fin-de-mes", "gracia", "feriado", "cuota-negativa" })
        {
            var (antiguo, nuevo) = await Calcular(id);
            Assert.Null(antiguo.Rechazo);
            Assert.Empty(Comparacion.Comparar(antiguo, nuevo));
        }

        Assert.All((await Calcular("seis-cuotas")).Antiguo.Cuotas, cuota => Assert.Equal(178_398, cuota.Capital + cuota.Interes));
        var (tasa, n) = (0.24 / 12, 6);
        Assert.Equal(178_526, Math.Round(1_000_000 * tasa / (1 - Math.Pow(1 + tasa, -n))));

        Assert.Equal([31, 28, 28, 28, 28, 28], (await Calcular("fin-de-mes")).Antiguo.Cuotas.Select(cuota => cuota.Vencimiento.Day));

        var gracia = (await Calcular("gracia")).Antiguo.Cuotas;
        Assert.All(gracia.Take(2), cuota => Assert.Equal(0, cuota.Capital + cuota.Interes));
        Assert.True(gracia[2].Interes < gracia[2].Saldo * 0.025m);

        Assert.Equal([new(2026, 5, 4), new(2026, 6, 1)], (await Calcular("feriado")).Antiguo.Cuotas.Take(2).Select(cuota => cuota.Vencimiento));

        var negativa = (await Calcular("cuota-negativa")).Antiguo.Cuotas[^1];
        Assert.True(negativa.Capital + negativa.Interes < 0);

        var (disparada, rechazada) = await Calcular("tasa-alta");
        Assert.Equal(-40_264_089, disparada.Cuotas[^1].Capital + disparada.Cuotas[^1].Interes);
        Assert.NotNull(rechazada.Rechazo);

        var (ceros, sinMonto) = await Calcular("monto-cero");
        Assert.All(ceros.Cuotas, cuota => Assert.Equal(0, cuota.Capital + cuota.Interes));
        Assert.NotNull(sinMonto.Rechazo);
    }

    [Fact]
    public async Task Cada_error_preparado_se_nota_en_su_lamina_y_en_el_cambio_gradual()
    {
        foreach (var error in ErroresPreparados.Lista)
        {
            var romper = await _cliente.GetStringAsync("/romper?error=" + error.Id);
            Assert.Contains("class=\"diferencias\"", romper);
            Assert.Contains("distinta", romper);

            var gradual = await _cliente.GetStringAsync("/gradual?quien=nuevo&falla=" + error.Id);
            Assert.Contains("clientes recibieron una tabla equivocada", gradual);
            Assert.Contains("id=\"volver\"", gradual);
        }
    }

    [Fact]
    public async Task Los_casos_que_ofrece_la_pagina_salen_igual_que_lo_grabado()
    {
        foreach (var caso in Casos.EnGradual)
            Assert.Empty(Comparacion.Comparar(caso.Esperado, (await Motores.Antiguo(caso.Credito, default)).Resultado));
    }

    [Fact]
    public async Task Cada_regla_trae_su_caso_y_su_cita_al_codigo()
    {
        var reglas = sitio.Services.GetRequiredService<Diagnostico>().Grupos.SelectMany(grupo => grupo.Reglas).ToList();
        Assert.Equal(24, reglas.Count);
        foreach (var regla in reglas)
        {
            // La cita lleva a una línea que existe en el código antiguo guardado en este repositorio.
            var citas = Regex.Matches(regla.Evidencia, "href=\"https://github.com/Gervasio02/Portafolio/blob/main/modernizador/([^\"#]+)#L(\\d+)\"");
            Assert.True(citas.Count > 0, regla.Id + " no cita el código.");
            foreach (Match cita in citas)
                Assert.InRange(int.Parse(cita.Groups[2].Value), 1, File.ReadLines(Path.Combine(Carpeta(), cita.Groups[1].Value)).Count());
        }

        var html = await _cliente.GetStringAsync("/diagnostico");
        Assert.All(Ejemplos.Lista, ejemplo => Assert.Contains($"id=\"{ejemplo.Regla.ToLowerInvariant()}\"", html));
        // Restos de Markdown sin convertir.
        Assert.DoesNotContain("](", html);
        Assert.DoesNotContain("**", html);
    }

    [Fact]
    public async Task Visitantes_simultaneos_reciben_cada_uno_su_credito()
    {
        // Periodos distintos a la vez: es lo que el motor antiguo mezcla si lo llaman dos hilos (regla R22).
        var consultas = Enumerable.Range(1, 24).Select(n => $"/comparar?tipo=capital-fijo&monto={n * 1000}&cada={Textos.Periodos[n % 3].Clave}").ToList();
        var juntos = new List<string>();
        foreach (var tanda in consultas.Chunk(6))
            juntos.AddRange(await Task.WhenAll(tanda.Select(_cliente.GetStringAsync)));

        for (var n = 1; n <= consultas.Count; n++)
        {
            Assert.Contains("Las 6 cuotas calzan en todo", juntos[n - 1]);
            Assert.Contains($": {Textos.Monto(n * 1000)} al 24 % anual", juntos[n - 1]);
        }
    }

    [Fact]
    public async Task No_deja_rastro_del_visitante()
    {
        var respuesta = await _cliente.GetAsync("/comparar?monto=7654321");
        Assert.False(respuesta.Headers.Contains("Set-Cookie"));
        Assert.DoesNotContain("7.654.321", await sitio.CreateClient(new() { BaseAddress = new("https://localhost") }).GetStringAsync("/comparar"));
    }

    [Fact]
    public async Task Cabeceras_de_seguridad_y_salud()
    {
        var pagina = await _cliente.GetAsync("/");
        Assert.Contains("default-src 'none'", pagina.Headers.GetValues("Content-Security-Policy").Single());
        Assert.Equal("nosniff", pagina.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.False(pagina.Headers.Contains("Access-Control-Allow-Origin"));

        var salud = await _cliente.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, salud.StatusCode);
        Assert.Equal("*", salud.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    [Fact]
    public async Task Una_direccion_que_no_existe_explica_que_hacer()
    {
        var respuesta = await _cliente.GetAsync("/lamina-7");
        Assert.Equal(HttpStatusCode.NotFound, respuesta.StatusCode);
        Assert.Contains("Esta lámina no existe", await respuesta.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Pasado_el_limite_por_minuto_se_pide_esperar()
    {
        await using var limitado = sitio.WithWebHostBuilder(builder => builder.UseSetting("Limites:CalculosPorMinuto", "2"));
        var cliente = limitado.CreateClient(new() { BaseAddress = new("https://localhost") });
        await cliente.GetAsync("/comparar");
        await cliente.GetAsync("/gradual");

        var tercera = await cliente.GetAsync("/romper?error=arrastre");
        Assert.Equal(HttpStatusCode.TooManyRequests, tercera.StatusCode);
        Assert.Equal("60", tercera.Headers.GetValues("Retry-After").Single());
        Assert.Contains("Muchos cálculos seguidos", await tercera.Content.ReadAsStringAsync());
        // Leer no cuenta.
        Assert.Equal(HttpStatusCode.OK, (await cliente.GetAsync("/diagnostico")).StatusCode);
    }

    [Fact]
    public async Task Detras_de_Azure_el_limite_es_por_la_direccion_real()
    {
        // La imagen enciende este ajuste con ASPNETCORE_FORWARDEDHEADERS_ENABLED.
        await using var publicado = sitio.WithWebHostBuilder(builder => builder
            .UseSetting("ForwardedHeaders_Enabled", "true").UseSetting("Limites:CalculosPorMinuto", "2"));
        var cliente = publicado.CreateClient(new() { BaseAddress = new("http://modernizador.example") });

        async Task<HttpResponseMessage> Pedir(string reenviada)
        {
            using var pedido = new HttpRequestMessage(HttpMethod.Get, "/comparar");
            pedido.Headers.Add("X-Forwarded-For", reenviada);
            pedido.Headers.Add("X-Forwarded-Proto", "https");
            return await cliente.SendAsync(pedido);
        }

        // La primera dirección la puede inventar el visitante; la última la escribe Azure.
        Assert.True((await Pedir("203.0.113.1, 198.51.100.7")).Headers.Contains("Strict-Transport-Security"));
        Assert.Equal(HttpStatusCode.OK, (await Pedir("203.0.113.2, 198.51.100.7")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Pedir("203.0.113.3, 198.51.100.7")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Pedir("203.0.113.3, 198.51.100.8")).StatusCode);

        // Un paso interno de Azure al final no puede juntar a todos los visitantes en uno solo.
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Pedir("198.51.100.7, 100.100.0.9")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Pedir("198.51.100.9, 100.100.0.9")).StatusCode);
        // Tampoco sirve inventar una dirección interna.
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Pedir("10.0.0.5, 198.51.100.7")).StatusCode);
    }

    [Fact]
    public async Task Con_el_motor_ocupado_no_se_acumulan_calculos()
    {
        using var motores = new Motores(new() { EnEspera = 1 });
        var lento = Ejemplos.Lista.Single(ejemplo => ejemplo.Id == "tasa-alta").Credito;
        var tareas = Enumerable.Range(0, 5).Select(n => motores.Antiguo(lento with { Monto = 1_000_000m + n }, default)).ToList();

        await Task.WhenAll(tareas.Select(tarea => tarea.ContinueWith(_ => { }, TaskScheduler.Default)));
        Assert.Equal(2, tareas.Count(tarea => tarea.IsCompletedSuccessfully));
        Assert.All(tareas.Where(tarea => tarea.IsFaulted), tarea => Assert.IsType<MotorOcupadoException>(tarea.Exception!.InnerException));

        // Y al terminar, vuelve a atender.
        Assert.NotEmpty((await motores.Antiguo(Ejemplos.Base, default)).Resultado.Cuotas);
    }
}

using System.Net.Http.Json;
using System.Text.RegularExpressions;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;

namespace BodegaNet.Pruebas;

/// <summary>
/// Cada prueba usa su propia base: un archivo SQLite temporal o, si existe
/// <c>BODEGANET_PRUEBAS_POSTGRES</c>, una base PostgreSQL con nombre único.
/// </summary>
public static class BaseDatosPrueba
{
    public static string? Postgres => Environment.GetEnvironmentVariable("BODEGANET_PRUEBAS_POSTGRES");

    public static Dictionary<string, string?> NuevaConfiguracion()
    {
        if (!string.IsNullOrWhiteSpace(Postgres))
        {
            var cadena = new NpgsqlConnectionStringBuilder(Postgres)
            {
                Database = "bodeganet_" + Guid.NewGuid().ToString("N")[..12],
            };
            return new() { ["ConnectionStrings:Default"] = cadena.ConnectionString };
        }

        var ruta = Path.Combine(Path.GetTempPath(), "bodeganet-pruebas", Guid.NewGuid().ToString("N") + ".db");
        return new() { ["SQLITE_RUTA"] = ruta };
    }
}

/// <summary>Contenedor de servicios real (sin servidor web) para probar el dominio.</summary>
public sealed class EntornoServicios : IAsyncDisposable
{
    private readonly ServiceProvider proveedor;

    private EntornoServicios(ServiceProvider proveedor) => this.proveedor = proveedor;

    public static async Task<EntornoServicios> CrearAsync()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(BaseDatosPrueba.NuevaConfiguracion()).Build();
        var servicios = new ServiceCollection();
        servicios.AddSingleton<IConfiguration>(config);
        servicios.AddLogging();
        servicios.AddSingleton(TimeProvider.System);
        servicios.AgregarBaseDatos();
        servicios.AddScoped<ServicioInventario>();
        servicios.AddScoped<ConsultasInventario>();
        servicios.AddScoped<ServicioCatalogo>();
        servicios.AddScoped<ServicioUsuarios>();
        servicios.AddScoped<RegistroActividad>();
        servicios.AddSingleton<IPasswordHasher<Usuario>, PasswordHasher<Usuario>>();
        var entorno = new EntornoServicios(servicios.BuildServiceProvider());
        await using var alcance = entorno.Alcance();
        await alcance.ServiceProvider.GetRequiredService<BodegaDbContext>().Database.MigrateAsync();
        return entorno;
    }

    public AsyncServiceScope Alcance() => proveedor.CreateAsyncScope();

    public async Task<T> ConAsync<T>(Func<IServiceProvider, Task<T>> accion)
    {
        await using var alcance = Alcance();
        return await accion(alcance.ServiceProvider);
    }

    public Task<Movimiento> EntradaAsync(int producto, int bodega, int cantidad, decimal costo) =>
        ConAsync(sp => sp.GetRequiredService<ServicioInventario>()
            .RegistrarEntradaAsync(new(producto, bodega, cantidad, costo, "Factura de prueba"), "pruebas"));

    public Task<Movimiento> SalidaAsync(int producto, int bodega, int cantidad) =>
        ConAsync(sp => sp.GetRequiredService<ServicioInventario>()
            .RegistrarSalidaAsync(new(producto, bodega, cantidad, "Guía de prueba"), "pruebas"));

    public Task<Existencia?> ExistenciaAsync(int producto, int bodega) =>
        ConAsync(sp => sp.GetRequiredService<BodegaDbContext>().Existencias.AsNoTracking()
            .SingleOrDefaultAsync(e => e.ProductoId == producto && e.BodegaId == bodega));

    public Task<int> ContarMovimientosAsync() =>
        ConAsync(sp => sp.GetRequiredService<BodegaDbContext>().Movimientos.CountAsync());

    /// <summary>Crea dos bodegas y un producto; devuelve sus identificadores.</summary>
    public Task<(int Producto, int Central, int Norte)> CatalogoAsync() =>
        ConAsync(async sp =>
        {
            var db = sp.GetRequiredService<BodegaDbContext>();
            var central = new Bodega { Codigo = "CEN", Nombre = "Central", Comuna = "Rancagua" };
            var norte = new Bodega { Codigo = "NOR", Nombre = "Norte", Comuna = "Quilicura" };
            var producto = new Producto { Sku = "PRB-001", Nombre = "Caja de prueba", Unidad = "un", StockMinimo = 5 };
            db.AddRange(central, norte, producto);
            await db.SaveChangesAsync();
            return (producto.Id, central.Id, norte.Id);
        });

    public async ValueTask DisposeAsync()
    {
        await using (var alcance = Alcance())
        {
            await alcance.ServiceProvider.GetRequiredService<BodegaDbContext>().Database.EnsureDeletedAsync();
        }

        await proveedor.DisposeAsync();
    }
}

/// <summary>
/// La app completa en memoria, con su propia base de datos. Usa el modo
/// empresa, con inventario ficticio y cuentas propias de las pruebas, para que
/// también ejerciten PostgreSQL: en modo demo cada visitante trabaja sobre SQLite.
/// </summary>
public class FabricaBodegaNet : WebApplicationFactory<Program>
{
    private readonly Dictionary<string, string?> configuracion = BaseDatosPrueba.NuevaConfiguracion();

    public const string ClaveComun = "Clave.De.Prueba.1";

    protected virtual Dictionary<string, string?> Ajustes => new()
    {
        ["BODEGANET_MODO"] = "empresa",
        ["BODEGANET_ADMIN_CORREO"] = "admin@empresa.test",
        ["BODEGANET_ADMIN_CLAVE"] = ClaveComun,
    };

    protected virtual bool ConInventario => true;

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);
        if (ConInventario)
        {
            SembrarAsync(host.Services).GetAwaiter().GetResult();
        }

        return host;
    }

    private static async Task SembrarAsync(IServiceProvider servicios)
    {
        await using var alcance = servicios.CreateAsyncScope();
        var proveedor = alcance.ServiceProvider;
        if (await proveedor.GetRequiredService<BodegaDbContext>().Bodegas.AnyAsync())
        {
            return; // Una segunda app sobre la misma base ya la encuentra sembrada.
        }

        var usuarios = proveedor.GetRequiredService<ServicioUsuarios>();
        await usuarios.CrearAsync("Bruno Bodeguero", "bodega@empresa.test", Roles.Bodeguero, ClaveComun);
        await usuarios.CrearAsync("Carla Consulta", "consulta@empresa.test", Roles.Consulta, ClaveComun);
        await SemillaDemo.SembrarInventarioAsync(
            proveedor.GetRequiredService<BodegaDbContext>(), proveedor.GetRequiredService<ServicioInventario>(), default);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("BODEGANET_LIMITE_ACCESO", "0");
        foreach (var (clave, valor) in configuracion.Concat(Ajustes))
        {
            builder.UseSetting(clave, valor);
        }
    }
}

/// <summary>Como se publica: un espacio privado por visitante.</summary>
public sealed class FabricaDemo : FabricaBodegaNet
{
    private readonly string ruta = Path.Combine(Path.GetTempPath(), "bodeganet-pruebas", Guid.NewGuid().ToString("N"), "demo.db");

    protected override Dictionary<string, string?> Ajustes => new() { ["SQLITE_RUTA"] = ruta };

    protected override bool ConInventario => false;
}

/// <summary>Uso real: sin cuentas de demo y con un administrador definido en el entorno.</summary>
public sealed class FabricaEmpresa : FabricaBodegaNet
{
    public const string Correo = "jefa@empresa.test";
    public const string Clave = ClaveComun;

    protected override bool ConInventario => false;

    protected override Dictionary<string, string?> Ajustes => new()
    {
        ["BODEGANET_MODO"] = "empresa",
        ["BODEGANET_ADMIN_CORREO"] = Correo,
        ["BODEGANET_ADMIN_CLAVE"] = Clave,
    };
}

/// <summary>Un navegador de prueba: guarda cookies y envía formularios con su token antifalsificación.</summary>
public sealed partial class Navegador(HttpClient cliente)
{
    public HttpClient Cliente { get; } = cliente;

    public static Navegador Nuevo(FabricaBodegaNet fabrica) =>
        new(fabrica.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false }));

    public Task<HttpResponseMessage> VerAsync(string ruta) => Cliente.GetAsync(ruta);

    public Task<string> HtmlAsync(string ruta) => Cliente.GetStringAsync(ruta);

    public async Task<HttpResponseMessage> EntrarAsync(string correo, string clave) =>
        await Cliente.PostAsJsonAsync("/api/sesion", new { correo, clave });

    public Task<HttpResponseMessage> InvitadoAsync() => EnviarAsync("/Login", "/Login?handler=Invitado");

    public Task<HttpResponseMessage> PerfilDesdeElIngresoAsync(string rol) =>
        EnviarAsync("/Login", "/Login?handler=Invitado", ("rol", rol));

    public Task<HttpResponseMessage> PerfilAsync(string rol) =>
        EnviarAsync("/", "/Practica?handler=Perfil", ("rol", rol), ("volver", "/"));

    /// <summary>Abre <paramref name="pagina"/>, toma su token y envía el formulario a <paramref name="destino"/>.</summary>
    public async Task<HttpResponseMessage> EnviarAsync(string pagina, string? destino, params (string Campo, string Valor)[] campos)
    {
        var html = await HtmlAsync(pagina);
        var token = Token().Match(html);
        Assert.True(token.Success, $"{pagina} no trae token antifalsificación.");
        var datos = campos.Select(c => KeyValuePair.Create(c.Campo, c.Valor))
            .Append(KeyValuePair.Create("__RequestVerificationToken", token.Groups[1].Value));
        return await Cliente.PostAsync(destino ?? pagina, new FormUrlEncodedContent(datos));
    }

    [GeneratedRegex("name=\"__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)\"")]
    public static partial Regex Token();
}

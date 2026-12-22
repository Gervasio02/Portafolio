using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace BodegaNet.Pruebas;

public sealed class ReglasInventarioPruebas
{
    private static Task<T> InventarioAsync<T>(EntornoServicios e, Func<ServicioInventario, Task<T>> accion) =>
        e.ConAsync(sp => accion(sp.GetRequiredService<ServicioInventario>()));

    private static Task<T> CatalogoAsync<T>(EntornoServicios e, Func<ServicioCatalogo, Task<T>> accion) =>
        e.ConAsync(sp => accion(sp.GetRequiredService<ServicioCatalogo>()));

    [Fact]
    public async Task ElMismoEnvioRepetidoSeRegistraUnaSolaVez()
    {
        await using var e = await EntornoServicios.CrearAsync();
        var (p, cen, nor) = await e.CatalogoAsync();
        await e.EntradaAsync(p, cen, 100, 1000m);
        var operacion = Guid.NewGuid();

        var resultados = await Task.WhenAll(Enumerable.Range(0, 5).Select(async _ =>
        {
            try
            {
                await InventarioAsync(e, i => i.RegistrarTransferenciaAsync(new(p, cen, nor, 10, null, operacion), "pruebas"));
                return true;
            }
            catch (OperacionRepetidaException)
            {
                return false;
            }
        }));

        Assert.Single(resultados, r => r);
        Assert.Equal(90, (await e.ExistenciaAsync(p, cen))!.Cantidad);
        Assert.Equal(10, (await e.ExistenciaAsync(p, nor))!.Cantidad);
    }

    [Fact]
    public async Task TrasladosCruzadosSimultaneosConservanLasUnidades()
    {
        await using var e = await EntornoServicios.CrearAsync();
        var (p, cen, nor) = await e.CatalogoAsync();
        await e.EntradaAsync(p, cen, 50, 1000m);
        await e.EntradaAsync(p, nor, 50, 1000m);

        await Task.WhenAll(Enumerable.Range(0, 6).Select(n => InventarioAsync(e, i => i.RegistrarTransferenciaAsync(
            n % 2 == 0 ? new(p, cen, nor, 5, null) : new(p, nor, cen, 5, null), "pruebas"))));

        Assert.Equal(50, (await e.ExistenciaAsync(p, cen))!.Cantidad);
        Assert.Equal(50, (await e.ExistenciaAsync(p, nor))!.Cantidad);
    }

    [Fact]
    public async Task UnSobranteNuncaEntraACostoCero()
    {
        await using var e = await EntornoServicios.CrearAsync();
        var (p, cen, nor) = await e.CatalogoAsync();

        var error = await Assert.ThrowsAsync<ReglaInventarioException>(() =>
            InventarioAsync(e, i => i.RegistrarAjusteAsync(new(p, cen, 10, "Sobrante"), "pruebas")));
        Assert.Contains("todavía no tiene un costo", error.Message);

        // Con costo conocido en otra bodega, se usa ese.
        await e.EntradaAsync(p, cen, 10, 1200m);
        var sobrante = await InventarioAsync(e, i => i.RegistrarAjusteAsync(new(p, nor, 3, "Sobrante"), "pruebas"));
        Assert.Equal(1200m, sobrante.CostoUnitario);
    }

    [Fact]
    public async Task ElSaldoYSuValorTienenTopeConUnMensajeClaro()
    {
        await using var e = await EntornoServicios.CrearAsync();
        var (p, cen, _) = await e.CatalogoAsync();
        var caro = await Assert.ThrowsAsync<ReglaInventarioException>(() => e.EntradaAsync(p, cen, 1_000_000, 1_000_000_000m));
        Assert.Contains("fuera de rango", caro.Message);

        await e.EntradaAsync(p, cen, 1_000_000, 1m);
        await e.ConAsync(sp => sp.GetRequiredService<BodegaDbContext>().Existencias
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Cantidad, ServicioInventario.SaldoMaximo)));
        var lleno = await Assert.ThrowsAsync<ReglaInventarioException>(() => e.EntradaAsync(p, cen, 1, 1m));
        Assert.Contains("100.000.000", lleno.Message);
    }

    [Fact]
    public async Task NoSeCierraUnaBodegaNiUnProductoConStock()
    {
        await using var e = await EntornoServicios.CrearAsync();
        var (p, cen, nor) = await e.CatalogoAsync();
        await e.EntradaAsync(p, cen, 4, 500m);
        var bodegaCerrada = new CambioBodega("CEN", "Central", "Rancagua", Activa: false);
        var productoInactivo = new CambioProducto("PRB-001", "Caja de prueba", "un", 5, Activo: false);

        Assert.Equal("Activa", (await Assert.ThrowsAsync<ReglaCampoException>(() => CatalogoAsync(e, c => c.GuardarBodegaAsync(cen, bodegaCerrada)))).Campo);
        Assert.Equal("Activo", (await Assert.ThrowsAsync<ReglaCampoException>(() => CatalogoAsync(e, c => c.GuardarProductoAsync(p, productoInactivo)))).Campo);
        Assert.Equal("Unidad", (await Assert.ThrowsAsync<ReglaCampoException>(() =>
            CatalogoAsync(e, c => c.GuardarProductoAsync(p, productoInactivo with { Unidad = "caja", Activo = true })))).Campo);

        // Una bodega vacía se cierra y deja de aceptar movimientos.
        await CatalogoAsync(e, c => c.GuardarBodegaAsync(nor, new("NOR", "Norte", "Quilicura", Activa: false)));
        await Assert.ThrowsAsync<NoEncontradoException>(() => e.EntradaAsync(p, nor, 1, 1m));
        await Assert.ThrowsAsync<NoEncontradoException>(() =>
            InventarioAsync(e, i => i.RegistrarTransferenciaAsync(new(p, cen, nor, 1, null), "pruebas")));
        Assert.Equal(4, (await e.ExistenciaAsync(p, cen))!.Cantidad);
    }

    [Fact]
    public async Task ElMismoSkuCreadoALaVezSeRechazaConUnMensajeYNoConUnError()
    {
        await using var e = await EntornoServicios.CrearAsync();

        var resultados = await Task.WhenAll(Enumerable.Range(0, 6).Select(async _ =>
        {
            try
            {
                await CatalogoAsync(e, c => c.GuardarProductoAsync(null, new("dup-001", "Repetido", "un", 0)));
                return "creado";
            }
            catch (ReglaCampoException ex)
            {
                return ex.Campo;
            }
        }));

        Assert.Single(resultados, r => r == "creado");
        Assert.Equal(5, resultados.Count(r => r == "Sku"));
    }

    [Fact]
    public async Task DosAdministradoresNoPuedenDejarLaEmpresaSinNinguno()
    {
        await using var e = await EntornoServicios.CrearAsync();
        Task<Usuario> Crear(string correo) => e.ConAsync(sp => sp.GetRequiredService<ServicioUsuarios>()
            .CrearAsync("Admin", correo, Roles.Administrador, "Clave.Inicial.1"));
        var ana = await Crear("ana@empresa.test");
        var beto = await Crear("beto@empresa.test");
        Task<bool> Desactivar(Usuario quien, Usuario aQuien) => e.ConAsync(async sp =>
        {
            sp.GetRequiredService<SesionActual>().UsuarioId = quien.Id;
            try
            {
                await sp.GetRequiredService<ServicioUsuarios>().EditarAsync(aQuien.Id, "Admin", Roles.Administrador, false);
                return true;
            }
            catch (ReglaInventarioException)
            {
                return false;
            }
        });

        await Task.WhenAll(Desactivar(ana, beto), Desactivar(beto, ana));

        var activos = await e.ConAsync(sp => sp.GetRequiredService<BodegaDbContext>().Usuarios.CountAsync(u => u.Activo));
        Assert.Equal(1, activos);
    }

    [Fact]
    public async Task LaMigracionConservaActivasLasCuentasYBodegasQueYaExistian()
    {
        await using var e = await EntornoServicios.CrearAsync();
        var (cuentas, bodegas) = await e.ConAsync(async sp =>
        {
            var db = sp.GetRequiredService<BodegaDbContext>();
            var inicial = db.Database.GetMigrations().First();
            await db.GetService<IMigrator>().MigrateAsync(inicial);
            await db.Database.ExecuteSqlRawAsync(
                """INSERT INTO "Bodegas" ("Codigo", "Nombre", "Comuna") VALUES ('ANT', 'Antigua', 'Talca')""");
            await db.Database.ExecuteSqlRawAsync(
                """INSERT INTO "Usuarios" ("Correo", "Nombre", "Rol", "ClaveHash") VALUES ('a@b.test', 'Antigua', 'Consulta', '')""");
            await db.Database.MigrateAsync();
            return (await db.Usuarios.SingleAsync(), await db.Bodegas.SingleAsync());
        });

        Assert.True(cuentas.Activo);
        Assert.True(bodegas.Activa);
    }
}

using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Datos;

/// <summary>
/// Aplica las migraciones y siembra datos ficticios si la base está vacía.
/// Los movimientos de demo pasan por <see cref="ServicioInventario"/>, así el
/// kardex inicial sigue las mismas reglas que uno registrado a mano.
/// </summary>
public static class SemillaDemo
{
    private sealed record Plan(
        string Sku, string Nombre, string Unidad, int Minimo,
        int Entrada1, decimal Costo1, int Entrada2, decimal Costo2,
        int TransferenciaNorte, int SalidaNorte, int SalidaCentral, int TransferenciaSur);

    private static readonly Plan[] Planes =
    [
        new("EMB-001", "Caja de cartón 40x30x30 cm", "un", 200, 600, 420m, 400, 465m, 250, 180, 220, 150),
        new("EMB-002", "Cinta de embalaje transparente 48 mm", "rollo", 60, 120, 890m, 80, 950m, 50, 40, 70, 30),
        new("EMB-003", "Film stretch 50 cm x 300 m", "rollo", 40, 60, 6900m, 30, 7350m, 25, 20, 45, 10),
        new("SEG-001", "Guantes de nitrilo talla M (caja de 100)", "caja", 30, 80, 5400m, 40, 5100m, 30, 26, 40, 15),
        new("SEG-002", "Casco de seguridad blanco", "un", 15, 25, 7990m, 0, 0m, 10, 6, 5, 3),
        new("FER-001", "Tornillo autoperforante 1\" (caja de 500)", "caja", 25, 70, 12500m, 50, 13200m, 30, 22, 25, 15),
        new("FER-002", "Pallet de madera 120x100 cm", "un", 50, 150, 8500m, 100, 9200m, 60, 55, 90, 40),
        new("LIM-001", "Detergente industrial 5 L", "bidón", 20, 40, 11990m, 0, 0m, 15, 12, 18, 6),
        new("ELE-001", "Ampolleta LED 12 W luz fría", "un", 40, 200, 1890m, 100, 1750m, 60, 45, 80, 50),
        new("OFI-001", "Resma papel carta 75 g", "resma", 25, 100, 3990m, 60, 4150m, 30, 28, 50, 20),
    ];

    public const string CorreoAdministrador = "admin@bodeganet.test";
    public const string CorreoBodeguero = "bodega@bodeganet.test";
    public const string CorreoConsulta = "consulta@bodeganet.test";

    /// <summary>Credenciales ficticias de la demo (también están en el README).</summary>
    public static readonly (string Correo, string Nombre, string Rol, string Clave)[] UsuariosDemo =
    [
        (CorreoAdministrador, "Ana Administradora", Roles.Administrador, "Admin.Demo2026"),
        (CorreoBodeguero, "Bruno Bodeguero", Roles.Bodeguero, "Bodega.Demo2026"),
        (CorreoConsulta, "Carla Consulta", Roles.Consulta, "Consulta.Demo2026"),
    ];

    public static async Task PrepararAsync(IServiceProvider servicios, CancellationToken ct = default)
    {
        var config = servicios.GetRequiredService<IConfiguration>();
        var modo = config.Modo();
        using (var principal = servicios.CreateScope())
        {
            var proveedor = principal.ServiceProvider;
            var db = proveedor.GetRequiredService<BodegaDbContext>();
            await db.Database.MigrateAsync(ct);
            await CerrarCuentasDemoAsync(db, ct);
            await AsegurarAdministradorAsync(proveedor, config, modo, ct);
        }

        if (modo == ModoApp.Demo)
        {
            await PrepararPlantillaAsync(servicios, ct);
        }
    }

    /// <summary>Base de ejemplo que se copia para cada visitante.</summary>
    private static async Task PrepararPlantillaAsync(IServiceProvider servicios, CancellationToken ct)
    {
        servicios.GetRequiredService<ServicioEspacios>().Vaciar();
        using var alcance = servicios.CreateScope();
        var proveedor = alcance.ServiceProvider;
        proveedor.GetRequiredService<SesionActual>().EspacioId = ServicioEspacios.Plantilla;
        var db = proveedor.GetRequiredService<BodegaDbContext>();
        await db.Database.MigrateAsync(ct);

        // Es una base desechable: se escribe sin esperar al disco para arrancar antes,
        // y sin WAL, para que el archivo principal contenga todo al copiarlo.
        await db.Database.OpenConnectionAsync(ct);
        await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=DELETE; PRAGMA synchronous=OFF;", ct);
        await SembrarCopiaAsync(proveedor, ct);
        await db.Database.CloseConnectionAsync();
    }

    /// <summary>Cuentas públicas e inventario de ejemplo: solo para la plantilla de las copias privadas.</summary>
    private static async Task SembrarCopiaAsync(IServiceProvider proveedor, CancellationToken ct)
    {
        var db = proveedor.GetRequiredService<BodegaDbContext>();
        if (!await db.Usuarios.AnyAsync(ct))
        {
            var hasher = proveedor.GetRequiredService<IPasswordHasher<Usuario>>();
            foreach (var (correo, nombre, rol, clave) in UsuariosDemo)
            {
                var usuario = new Usuario { Correo = correo, Nombre = nombre, Rol = rol };
                usuario.ClaveHash = hasher.HashPassword(usuario, clave);
                usuario.RenovarSello();
                db.Usuarios.Add(usuario);
            }

            // El invitado no tiene clave: es el respaldo si en la copia se cierra la cuenta de administrador.
            db.Usuarios.Add(new Usuario { Correo = ServicioUsuarios.CorreoInvitado, Nombre = "Invitado", Rol = Roles.Administrador });
            await db.SaveChangesAsync(ct);
        }

        if (!await db.Productos.AnyAsync(ct))
        {
            await SembrarInventarioAsync(db, proveedor.GetRequiredService<ServicioInventario>(), ct);
        }
    }

    /// <summary>Las claves de demo son públicas: en la base principal nunca quedan abiertas, sea cual sea el modo.</summary>
    private static async Task CerrarCuentasDemoAsync(BodegaDbContext db, CancellationToken ct)
    {
        var correos = UsuariosDemo.Select(u => u.Correo).Append(ServicioUsuarios.CorreoInvitado).ToList();
        foreach (var usuario in await db.Usuarios.Where(u => u.Activo && correos.Contains(u.Correo)).ToListAsync(ct))
        {
            usuario.Activo = false;
            usuario.RenovarSello();
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Crea la primera cuenta propia desde el entorno. Si ya existe no se toca:
    /// reiniciar la app nunca repone una clave que después se cambió.
    /// </summary>
    private static async Task AsegurarAdministradorAsync(IServiceProvider proveedor, IConfiguration config, ModoApp modo, CancellationToken ct)
    {
        var db = proveedor.GetRequiredService<BodegaDbContext>();
        var correo = config["BODEGANET_ADMIN_CORREO"]?.Trim().ToLowerInvariant();
        if (!string.IsNullOrEmpty(correo) && !await db.Usuarios.AnyAsync(u => u.Correo == correo, ct))
        {
            await proveedor.GetRequiredService<ServicioUsuarios>()
                .CrearAsync("Administrador", correo, Roles.Administrador, config["BODEGANET_ADMIN_CLAVE"], ct);
        }

        if (modo == ModoApp.Empresa && !await db.Usuarios.AnyAsync(u => u.Activo && u.Rol == Roles.Administrador, ct))
        {
            throw new InvalidOperationException(
                "El modo empresa necesita un administrador. Define BODEGANET_ADMIN_CORREO y BODEGANET_ADMIN_CLAVE.");
        }
    }

    /// <summary>Solo productos, bodegas y movimientos ficticios: nunca crea cuentas.</summary>
    public static async Task SembrarInventarioAsync(BodegaDbContext db, ServicioInventario inventario, CancellationToken ct)
    {
        var central = new Bodega { Codigo = "CEN", Nombre = "Bodega Central", Comuna = "Rancagua" };
        var norte = new Bodega { Codigo = "NOR", Nombre = "Centro de distribución Norte", Comuna = "Quilicura" };
        var sur = new Bodega { Codigo = "SUR", Nombre = "Bodega Sur", Comuna = "San Fernando" };
        db.Bodegas.AddRange(central, norte, sur);

        var productos = Planes
            .Select(p => new Producto { Sku = p.Sku, Nombre = p.Nombre, Unidad = p.Unidad, StockMinimo = p.Minimo })
            .ToArray();
        db.Productos.AddRange(productos);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();

        var inicio = DateTime.UtcNow.Date.AddDays(-30).AddHours(12);
        DateTime Dia(int dia, int i) => inicio.AddDays(dia).AddMinutes(i * 17);
        const string usuario = "Semilla de demo";

        // Se recorre por día para que el orden de los movimientos siga la fecha.
        for (var i = 0; i < Planes.Length; i++)
        {
            var p = Planes[i];
            await inventario.RegistrarEntradaAsync(
                new(productos[i].Id, central.Id, p.Entrada1, p.Costo1, $"Factura proveedor {4100 + i}"), usuario, Dia(1, i), ct);
        }

        for (var i = 0; i < Planes.Length; i++)
        {
            var p = Planes[i];
            if (p.Entrada2 > 0)
            {
                await inventario.RegistrarEntradaAsync(
                    new(productos[i].Id, central.Id, p.Entrada2, p.Costo2, $"Factura proveedor {4200 + i}"), usuario, Dia(8, i), ct);
            }
        }

        for (var i = 0; i < Planes.Length; i++)
        {
            await inventario.RegistrarTransferenciaAsync(
                new(productos[i].Id, central.Id, norte.Id, Planes[i].TransferenciaNorte, null), usuario, Dia(12, i), ct);
        }

        for (var i = 0; i < Planes.Length; i++)
        {
            await inventario.RegistrarSalidaAsync(
                new(productos[i].Id, norte.Id, Planes[i].SalidaNorte, $"Guía de despacho {7300 + i}"), usuario, Dia(15, i), ct);
        }

        for (var i = 0; i < Planes.Length; i++)
        {
            await inventario.RegistrarSalidaAsync(
                new(productos[i].Id, central.Id, Planes[i].SalidaCentral, $"Guía de despacho {7400 + i}"), usuario, Dia(20, i), ct);
        }

        for (var i = 0; i < Planes.Length; i++)
        {
            await inventario.RegistrarTransferenciaAsync(
                new(productos[i].Id, central.Id, sur.Id, Planes[i].TransferenciaSur, null), usuario, Dia(24, i), ct);
        }

        await inventario.RegistrarAjusteAsync(
            new(productos[0].Id, central.Id, -3, "Conteo cíclico: cajas dañadas por humedad"), usuario, Dia(27, 0), ct);
        await inventario.RegistrarAjusteAsync(
            new(productos[6].Id, norte.Id, 2, "Conteo cíclico: sobrante sin registrar"), usuario, Dia(27, 1), ct);
    }
}

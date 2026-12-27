using System.Globalization;
using System.Security.Claims;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Servicios;

/// <summary>
/// Decide sobre qué base entra cada persona. En la demo, las cuentas públicas
/// abren siempre un espacio privado; una cuenta propia usa la base principal.
/// </summary>
public sealed class ServicioAcceso(
    IServiceScopeFactory alcances, ServicioEspacios espacios, IConfiguration config, IDataProtectionProvider proteccion)
{
    public const string ClaimEspacio = "bodeganet:espacio";
    public const string ClaimSello = "bodeganet:sello";
    private const string CookieEspacio = "bodeganet.espacio";

    /// <summary>Perfiles que se pueden probar sin clave en la demo.</summary>
    public static readonly (string Rol, string Correo)[] Perfiles =
    [
        (Roles.Administrador, SemillaDemo.CorreoAdministrador),
        (Roles.Bodeguero, SemillaDemo.CorreoBodeguero),
        (Roles.Consulta, SemillaDemo.CorreoConsulta),
    ];

    private readonly IDataProtector protector = proteccion.CreateProtector("BodegaNet.Espacio");

    /// <summary>Solo la demo con espacios privados deja elegir administrador, bodeguero o consulta.</summary>
    public bool PermiteElegirPerfil => config.Modo() == ModoApp.Demo;

    public async Task<Usuario?> EntrarConClaveAsync(HttpContext http, string correo, string clave, CancellationToken ct)
    {
        var normalizado = correo.Trim().ToLowerInvariant();
        if (config.Modo() == ModoApp.Demo)
        {
            // Primero el espacio de este navegador: ahí pueden existir cuentas creadas por quien practica.
            var previo = EspacioDelNavegador(http);
            if (previo is not null && await ExisteAsync(previo, normalizado, ct))
            {
                return await ValidarYFirmarAsync(http, previo, normalizado, clave, ct);
            }

            if (SemillaDemo.UsuariosDemo.Any(u => u.Correo == normalizado) || normalizado == ServicioUsuarios.CorreoInvitado)
            {
                if (!SemillaDemo.UsuariosDemo.Any(u => u.Correo == normalizado && u.Clave == clave))
                {
                    return null;
                }

                return await ValidarYFirmarAsync(http, await espacios.CrearAsync(ct), normalizado, clave, ct);
            }
        }

        return await ValidarYFirmarAsync(http, null, normalizado, clave, ct);
    }

    /// <summary>
    /// Entra a la demo con un perfil, reutilizando el espacio del navegador si sigue
    /// vigente. Devuelve <c>null</c> si el rol no existe o si en esa copia la cuenta
    /// ya no está activa con ese rol: un botón nunca abre un rol distinto del que dice.
    /// </summary>
    public async Task<Usuario?> EntrarComoInvitadoAsync(HttpContext http, string? rol, CancellationToken ct)
    {
        if (!PermiteElegirPerfil)
        {
            return null;
        }

        rol = string.IsNullOrEmpty(rol) ? Roles.Administrador : rol;
        if (Perfiles.FirstOrDefault(p => p.Rol == rol).Correo is not { } correo)
        {
            return null;
        }

        // Quien ya practica sigue en su espacio: cambiar de perfil nunca gasta uno nuevo.
        var espacio = http.User.FindFirstValue(ClaimEspacio) ?? EspacioDelNavegador(http) ?? await espacios.CrearAsync(ct);
        var usuario = await EnBaseAsync(espacio, u => u.EntrarDemoAsync(correo, rol, ct), http);

        // Si en la copia se cerró la cuenta de administrador, el invitado evita quedar sin salida.
        return usuario is null && rol == Roles.Administrador
            ? await EnBaseAsync(espacio, u => u.EntrarDemoAsync(ServicioUsuarios.CorreoInvitado, rol, ct), http)
            : usuario;
    }

    /// <summary>Descarta lo hecho en el espacio y entra a uno nuevo con los datos de ejemplo.</summary>
    public async Task ReiniciarEspacioAsync(HttpContext http, CancellationToken ct)
    {
        var anterior = http.User.FindFirstValue(ClaimEspacio);
        var nuevo = await espacios.CrearAsync(ct);
        await EnBaseAsync(nuevo, u => u.EntrarDemoAsync(SemillaDemo.CorreoAdministrador, Roles.Administrador, ct), http);
        if (anterior is not null)
        {
            espacios.Eliminar(anterior);
        }
    }

    public static Task FirmarAsync(HttpContext http, Usuario usuario, string? espacio)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, usuario.Id.ToString(CultureInfo.InvariantCulture)),
            new(ClaimTypes.Name, usuario.Nombre),
            new(ClaimTypes.Email, usuario.Correo),
            new(ClaimTypes.Role, usuario.Rol),
            new(ClaimSello, usuario.Sello),
        };
        if (espacio is not null)
        {
            claims.Add(new(ClaimEspacio, espacio));
        }

        var identidad = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        return http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identidad));
    }

    private Task<Usuario?> ValidarYFirmarAsync(HttpContext http, string? espacio, string correo, string clave, CancellationToken ct) =>
        EnBaseAsync(espacio, u => u.ValidarAsync(correo, clave, ct), http);

    private async Task<Usuario?> EnBaseAsync(string? espacio, Func<ServicioUsuarios, Task<Usuario?>> entrar, HttpContext http)
    {
        await using var alcance = alcances.CreateAsyncScope();
        alcance.ServiceProvider.GetRequiredService<SesionActual>().EspacioId = espacio;
        var usuario = await entrar(alcance.ServiceProvider.GetRequiredService<ServicioUsuarios>());
        if (usuario is null)
        {
            return null;
        }

        await FirmarAsync(http, usuario, espacio);
        if (espacio is not null)
        {
            http.Response.Cookies.Append(CookieEspacio, protector.Protect(espacio), new CookieOptions
            {
                HttpOnly = true,
                SameSite = SameSiteMode.Lax,
                Secure = http.Request.IsHttps,
                IsEssential = true,
            });
        }

        return usuario;
    }

    private async Task<bool> ExisteAsync(string espacio, string correo, CancellationToken ct)
    {
        await using var alcance = alcances.CreateAsyncScope();
        alcance.ServiceProvider.GetRequiredService<SesionActual>().EspacioId = espacio;
        return await alcance.ServiceProvider.GetRequiredService<BodegaDbContext>().Usuarios.AnyAsync(u => u.Correo == correo, ct);
    }

    private string? EspacioDelNavegador(HttpContext http)
    {
        if (!http.Request.Cookies.TryGetValue(CookieEspacio, out var protegido))
        {
            return null;
        }

        try
        {
            var id = protector.Unprotect(protegido);
            return espacios.Usar(id) ? id : null;
        }
        catch (System.Security.Cryptography.CryptographicException)
        {
            return null;
        }
    }
}

/// <summary>
/// En cada solicitud comprueba que la cuenta siga activa, con el mismo rol y el
/// mismo sello. Un rol revocado deja de servir de inmediato, no cuando vence la cookie.
/// </summary>
public static class ValidacionSesion
{
    public const string Motivo = "bodeganet:motivo";

    public static async Task ValidarAsync(CookieValidatePrincipalContext ctx)
    {
        var servicios = ctx.HttpContext.RequestServices;
        var sesion = servicios.GetRequiredService<SesionActual>();
        var espacio = ctx.Principal?.FindFirstValue(ServicioAcceso.ClaimEspacio);
        if (espacio is not null)
        {
            if (!servicios.GetRequiredService<ServicioEspacios>().Usar(espacio))
            {
                await RechazarAsync(ctx, "practica");
                return;
            }

            sesion.EspacioId = espacio;
        }

        var sello = ctx.Principal?.FindFirstValue(ServicioAcceso.ClaimSello);
        if (sello is null || !int.TryParse(ctx.Principal!.FindFirstValue(ClaimTypes.NameIdentifier), CultureInfo.InvariantCulture, out var id))
        {
            await RechazarAsync(ctx, "cuenta");
            return;
        }

        var usuario = await servicios.GetRequiredService<BodegaDbContext>().Usuarios.AsNoTracking()
            .SingleOrDefaultAsync(u => u.Id == id, ctx.HttpContext.RequestAborted);
        if (usuario is null || !usuario.Activo || usuario.Sello != sello || usuario.Rol != ctx.Principal!.Rol())
        {
            await RechazarAsync(ctx, "cuenta");
            return;
        }

        sesion.UsuarioId = usuario.Id;
        sesion.Nombre = usuario.Nombre;
        if (usuario.Nombre != ctx.Principal!.Nombre())
        {
            // El nombre se editó: se actualiza en la solicitud sin cerrar la sesión.
            var identidad = (ClaimsIdentity)ctx.Principal!.Identity!;
            identidad.RemoveClaim(identidad.FindFirst(ClaimTypes.Name));
            identidad.AddClaim(new(ClaimTypes.Name, usuario.Nombre));
            ctx.ShouldRenew = true;
        }
    }

    private static Task RechazarAsync(CookieValidatePrincipalContext ctx, string motivo)
    {
        ctx.RejectPrincipal();
        ctx.HttpContext.Items[Motivo] = motivo;
        return ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    }
}

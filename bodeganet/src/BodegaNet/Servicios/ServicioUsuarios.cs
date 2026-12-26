using System.Data;
using System.Data.Common;
using System.Net.Mail;
using System.Security.Claims;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace BodegaNet.Servicios;

/// <summary>Cuentas: validación de claves y administración de usuarios y roles.</summary>
public sealed class ServicioUsuarios(
    BodegaDbContext db, IPasswordHasher<Usuario> hasher, RegistroActividad actividad, SesionActual sesion, TimeProvider reloj)
{
    public const string CorreoInvitado = "invitado@bodeganet.test";
    public const int ClaveMinima = 10;
    public const int ClaveMaxima = 100;

    public async Task<Usuario?> ValidarAsync(string correo, string clave, CancellationToken ct = default)
    {
        var normalizado = Normalizar(correo);
        var usuario = await db.Usuarios.SingleOrDefaultAsync(u => u.Correo == normalizado, ct);
        if (usuario is null || !usuario.Activo || string.IsNullOrEmpty(usuario.ClaveHash))
        {
            // Se calcula un hash igual para no revelar por tiempo si el correo existe.
            hasher.HashPassword(new Usuario { Correo = "", Nombre = "", Rol = "" }, clave);
            return null;
        }

        if (hasher.VerifyHashedPassword(usuario, usuario.ClaveHash, clave) == PasswordVerificationResult.Failed)
        {
            actividad.Anotar(CategoriaActividad.Acceso, "Intento de acceso con una clave incorrecta.", usuario.Nombre, usuario.Id);
            await db.SaveChangesAsync(ct);
            return null;
        }

        await AnotarAccesoAsync(usuario, "Inició sesión.", ct);
        return usuario;
    }

    /// <summary>
    /// Entra sin clave con una cuenta de demo. Solo se llama desde un espacio privado,
    /// y la cuenta debe conservar el <paramref name="rol"/> pedido.
    /// </summary>
    public async Task<Usuario?> EntrarDemoAsync(string correo, string rol, CancellationToken ct = default)
    {
        var usuario = await db.Usuarios.SingleOrDefaultAsync(u => u.Correo == correo && u.Activo && u.Rol == rol, ct);
        if (usuario is not null)
        {
            await AnotarAccesoAsync(usuario, $"Entró a la demo con el perfil {usuario.Rol}.", ct);
        }

        return usuario;
    }

    public async Task<Usuario> CrearAsync(string? nombre, string? correo, string? rol, string? clave, CancellationToken ct = default)
    {
        var limpio = ValidarNombre(nombre);
        var normalizado = Normalizar(correo);
        if (normalizado.Length is 0 or > 120 || !MailAddress.TryCreate(normalizado, out var direccion) || direccion.Address != normalizado)
        {
            throw new ReglaCampoException("Correo", "Escribe un correo válido, como nombre@empresa.cl.");
        }

        ValidarRol(rol);
        ValidarClave(clave, "Clave");
        if (await db.Usuarios.AnyAsync(u => u.Correo == normalizado, ct))
        {
            throw new ReglaCampoException("Correo", $"Ya hay una cuenta con {normalizado}.");
        }

        var usuario = new Usuario { Correo = normalizado, Nombre = limpio, Rol = rol! };
        usuario.ClaveHash = hasher.HashPassword(usuario, clave!);
        usuario.RenovarSello();
        db.Usuarios.Add(usuario);
        actividad.Anotar(CategoriaActividad.Usuario, $"Creó la cuenta de {limpio} ({normalizado}) con rol {rol}.");
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ErroresBase.EsDuplicado(ex))
        {
            db.ChangeTracker.Clear();
            throw new ReglaCampoException("Correo", $"Ya hay una cuenta con {normalizado}.");
        }

        return usuario;
    }

    /// <summary>
    /// Cambia nombre, rol y estado. Nadie puede quitarse a sí mismo el acceso y
    /// siempre queda al menos un administrador activo, aunque dos
    /// administradores se editen mutuamente al mismo tiempo.
    /// </summary>
    public async Task EditarAsync(int id, string? nombre, string? rol, bool activo, CancellationToken ct = default)
    {
        var limpio = ValidarNombre(nombre);
        ValidarRol(rol);
        try
        {
            await using var transaccion = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var usuario = await BuscarAsync(id, ct);
            if (id == sesion.UsuarioId && (usuario.Rol != rol || !activo))
            {
                throw new ReglaCampoException(usuario.Rol != rol ? "Rol" : "Activo",
                    "No puedes cambiar tu propio rol ni desactivarte. Pídeselo a otro administrador.");
            }

            var dejaDeAdministrar = usuario.Activo && usuario.Rol == Roles.Administrador && (!activo || rol != Roles.Administrador);
            if (dejaDeAdministrar
                && !await db.Usuarios.AnyAsync(u => u.Id != id && u.Activo && u.Rol == Roles.Administrador, ct))
            {
                throw new ReglaCampoException("Rol", "Es el único administrador activo. Nombra a otro antes de cambiarlo.");
            }

            var cambios = ServicioCatalogo.Cambios(
                ("nombre", usuario.Nombre, limpio),
                ("rol", usuario.Rol, rol!),
                ("estado", usuario.Activo ? "activa" : "desactivada", activo ? "activa" : "desactivada"));
            if (cambios is null)
            {
                return;
            }

            if (usuario.Rol != rol || usuario.Activo != activo)
            {
                usuario.RenovarSello();
            }

            actividad.Anotar(CategoriaActividad.Usuario, $"Editó la cuenta {usuario.Correo}: {cambios}.");
            usuario.Nombre = limpio;
            usuario.Rol = rol!;
            usuario.Activo = activo;
            await db.SaveChangesAsync(ct);
            await transaccion.CommitAsync(ct);
        }
        catch (Exception ex) when (VieneDeLaBase(ex))
        {
            db.ChangeTracker.Clear();
            throw new ReglaInventarioException("Otra persona cambió los usuarios al mismo tiempo. Revisa la lista e intenta de nuevo.");
        }
    }

    /// <summary>
    /// Según el momento del choque, PostgreSQL entrega el error directo o envuelto
    /// en una o dos excepciones de EF Core: hay que mirar toda la cadena.
    /// </summary>
    private static bool VieneDeLaBase(Exception? ex) =>
        ex is not null && (ex is DbUpdateException or DbException || VieneDeLaBase(ex.InnerException));

    /// <summary>Un administrador asigna una clave nueva; las sesiones abiertas de esa cuenta se cierran.</summary>
    public async Task RestablecerClaveAsync(int id, string? nueva, CancellationToken ct = default)
    {
        ValidarClave(nueva, "Clave");
        var usuario = await BuscarAsync(id, ct);
        CambiarClave(usuario, nueva!);
        actividad.Anotar(CategoriaActividad.Usuario, $"Asignó una clave nueva a {usuario.Correo}.");
        await db.SaveChangesAsync(ct);
    }

    public async Task<Usuario> CambiarClavePropiaAsync(int id, string? actual, string? nueva, CancellationToken ct = default)
    {
        var usuario = await BuscarAsync(id, ct);
        if (string.IsNullOrEmpty(usuario.ClaveHash))
        {
            throw new ReglaInventarioException("El invitado entra sin clave, así que no hay una que cambiar.");
        }

        if (hasher.VerifyHashedPassword(usuario, usuario.ClaveHash, actual ?? "") == PasswordVerificationResult.Failed)
        {
            throw new ReglaCampoException("Actual", "La clave actual no coincide.");
        }

        ValidarClave(nueva, "Nueva");
        if (nueva == actual)
        {
            throw new ReglaCampoException("Nueva", "La clave nueva debe ser distinta de la actual.");
        }

        CambiarClave(usuario, nueva!);
        actividad.Anotar(CategoriaActividad.Usuario, "Cambió su propia clave.");
        await db.SaveChangesAsync(ct);
        return usuario;
    }

    private static string Normalizar(string? correo) => (correo ?? "").Trim().ToLowerInvariant();

    private static string ValidarNombre(string? nombre)
    {
        var limpio = (nombre ?? "").Trim();
        return limpio.Length is >= 2 and <= 80
            ? limpio
            : throw new ReglaCampoException("Nombre", "El nombre debe tener entre 2 y 80 caracteres.");
    }

    private static void ValidarRol(string? rol)
    {
        if (!Roles.Todos.Contains(rol))
        {
            throw new ReglaCampoException("Rol", "Elige un rol de la lista.");
        }
    }

    private static void ValidarClave(string? clave, string campo)
    {
        if ((clave ?? "").Length is < ClaveMinima or > ClaveMaxima || string.IsNullOrWhiteSpace(clave))
        {
            throw new ReglaCampoException(campo, $"La clave debe tener entre {ClaveMinima} y {ClaveMaxima} caracteres.");
        }
    }

    private void CambiarClave(Usuario usuario, string nueva)
    {
        usuario.ClaveHash = hasher.HashPassword(usuario, nueva);
        usuario.RenovarSello();
    }

    private async Task<Usuario> BuscarAsync(int id, CancellationToken ct) =>
        await db.Usuarios.SingleOrDefaultAsync(u => u.Id == id, ct)
        ?? throw new NoEncontradoException("La cuenta no existe.");

    private async Task AnotarAccesoAsync(Usuario usuario, string detalle, CancellationToken ct)
    {
        usuario.UltimoAcceso = reloj.GetUtcNow().UtcDateTime;
        actividad.Anotar(CategoriaActividad.Acceso, detalle, usuario.Nombre, usuario.Id);
        await db.SaveChangesAsync(ct);
    }
}

public static class UsuarioActual
{
    public static string Nombre(this ClaimsPrincipal usuario) => usuario.Identity?.Name ?? "desconocido";

    public static string Rol(this ClaimsPrincipal usuario) => usuario.FindFirstValue(ClaimTypes.Role) ?? "";

    public static bool PuedeMover(this ClaimsPrincipal usuario) =>
        usuario.IsInRole(Roles.Administrador) || usuario.IsInRole(Roles.Bodeguero);

    public static bool EsAdministrador(this ClaimsPrincipal usuario) => usuario.IsInRole(Roles.Administrador);

    /// <summary>Verdadero si trabaja en un espacio de práctica privado de la demo.</summary>
    public static bool EnPractica(this ClaimsPrincipal usuario) => usuario.HasClaim(c => c.Type == ServicioAcceso.ClaimEspacio);
}

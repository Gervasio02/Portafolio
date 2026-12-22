using System.Security.Cryptography;
using System.Text;

namespace Caja.Dominio;

public enum Rol { Dueno, Cajero }

public enum Permiso
{
    Vender,
    Anular,
    CambiarPrecio,
    DescuentoMayor,
    FiadoSobreLimite,
    AjustarStock,
    EditarProductos,
    VerGanancias,
    Configurar,
    Restaurar,
    BorrarCliente,
}

public static class Permisos
{
    public static bool Tiene(Rol rol, Permiso permiso) => rol == Rol.Dueno || permiso == Permiso.Vender;

    public static string Explicar(Permiso permiso) => permiso switch
    {
        Permiso.Anular => "Anular o devolver una venta",
        Permiso.CambiarPrecio => "Cambiar un precio",
        Permiso.DescuentoMayor => "Hacer un descuento más alto que lo permitido",
        Permiso.FiadoSobreLimite => "Fiar por sobre el límite del cliente",
        Permiso.AjustarStock => "Corregir el stock",
        Permiso.EditarProductos => "Crear o cambiar productos",
        Permiso.VerGanancias => "Ver las ganancias",
        Permiso.Configurar => "Cambiar los ajustes",
        Permiso.Restaurar => "Recuperar un respaldo",
        Permiso.BorrarCliente => "Borrar los datos de un cliente",
        _ => "Vender",
    };
}

/// <summary>PIN guardado como PBKDF2-SHA256 con sal propia. Nunca se guarda ni se registra el PIN.</summary>
public sealed record ClaveGuardada(byte[] Hash, byte[] Sal, int Iteraciones)
{
    public const int IteracionesActuales = 600_000;
    private const int LargoHash = 32;

    public static ClaveGuardada Crear(string secreto, int iteraciones = IteracionesActuales)
    {
        var sal = RandomNumberGenerator.GetBytes(16);
        return new ClaveGuardada(Derivar(secreto, sal, iteraciones), sal, iteraciones);
    }

    public bool Coincide(string secreto) =>
        CryptographicOperations.FixedTimeEquals(Derivar(secreto, Sal, Iteraciones), Hash);

    private static byte[] Derivar(string secreto, byte[] sal, int iteraciones) =>
        Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes(secreto), sal, iteraciones, HashAlgorithmName.SHA256, LargoHash);
}

public static class Pin
{
    public const int Minimo = 4;
    public const int Maximo = 8;

    public static void Validar(string pin)
    {
        if (pin.Length is < Minimo or > Maximo || !pin.All(char.IsAsciiDigit))
            throw new ReglaException($"El PIN debe tener entre {Minimo} y {Maximo} números.");
        if (pin.Distinct().Count() == 1 || EsEscalera(pin, 1) || EsEscalera(pin, -1))
            throw new ReglaException("Ese PIN es muy fácil de adivinar. Evita números repetidos o seguidos, como 1111 o 1234.");
    }

    private static bool EsEscalera(string pin, int paso) =>
        pin.Zip(pin.Skip(1)).All(par => par.Second - par.First == paso);
}

/// <summary>Después de cinco intentos fallidos la espera crece; el contador solo vuelve a cero al acertar.</summary>
public static class Bloqueo
{
    public const int IntentosLibres = 5;
    public static readonly TimeSpan Maxima = TimeSpan.FromHours(1);

    public static TimeSpan Espera(int fallidos) => fallidos switch
    {
        < IntentosLibres => TimeSpan.Zero,
        IntentosLibres => TimeSpan.FromMinutes(1),
        IntentosLibres + 1 => TimeSpan.FromMinutes(5),
        IntentosLibres + 2 => TimeSpan.FromMinutes(15),
        _ => Maxima,
    };
}

/// <summary>
/// Código para recuperar el PIN del dueño: 20 caracteres al azar (100 bits), sin letras que se confundan.
/// Se muestra una sola vez; en la base queda solo su hash.
/// </summary>
public static class CodigoRecuperacion
{
    private const string Alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public static string Nuevo()
    {
        var letras = RandomNumberGenerator.GetItems<char>(Alfabeto, 20);
        return string.Join('-', letras.Chunk(5).Select(g => new string(g)));
    }

    /// <summary>Acepta minúsculas, espacios y guiones de más al escribirlo a mano.</summary>
    public static string Normalizar(string? codigo) =>
        new([.. (codigo ?? "").ToUpperInvariant().Where(char.IsAsciiLetterOrDigit)]);
}

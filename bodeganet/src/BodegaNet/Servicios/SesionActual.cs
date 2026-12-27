namespace BodegaNet.Servicios;

/// <summary>
/// Quién hace la solicitud y sobre qué base trabaja. La completa
/// <see cref="ValidacionSesion"/> antes de que se use la base de datos.
/// </summary>
public sealed class SesionActual
{
    /// <summary>Espacio de práctica privado; <c>null</c> significa la base principal.</summary>
    public string? EspacioId { get; set; }

    public int? UsuarioId { get; set; }

    public string? Nombre { get; set; }
}

public enum ModoApp
{
    /// <summary>Cada visitante recibe una copia privada con datos ficticios (predeterminado).</summary>
    Demo,

    /// <summary>Uso real: sin cuentas de demo ni acceso de invitado.</summary>
    Empresa,
}

public static class ConfiguracionApp
{
    public static ModoApp Modo(this IConfiguration config)
    {
        var valor = config["BODEGANET_MODO"];
        if (string.IsNullOrWhiteSpace(valor))
        {
            return ModoApp.Demo;
        }

        return valor.Trim().ToLowerInvariant() switch
        {
            "demo" => ModoApp.Demo,
            // Existió para pruebas: abría la base principal con las claves públicas.
            "compartida" => throw new InvalidOperationException("BODEGANET_MODO=compartida se retiró: las claves públicas abrían una base común. Usa demo o empresa."),
            "empresa" => ModoApp.Empresa,
            _ => throw new InvalidOperationException($"BODEGANET_MODO no admite «{valor}». Usa demo o empresa."),
        };
    }

    /// <summary>Intentos de acceso permitidos por dirección IP cada cinco minutos.</summary>
    public static int LimiteAcceso(this IConfiguration config) => config.GetValue("BODEGANET_LIMITE_ACCESO", 30);
}

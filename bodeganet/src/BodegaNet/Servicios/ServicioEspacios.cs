using System.Collections.Concurrent;
using System.Security.Cryptography;
using BodegaNet.Datos;

namespace BodegaNet.Servicios;

/// <summary>
/// Espacios de práctica de la demo: cada visitante trabaja sobre su propia
/// copia SQLite de los datos de ejemplo. Así puede probar todo, incluida la
/// administración, sin tocar lo que ven los demás.
/// </summary>
public sealed class ServicioEspacios(IConfiguration config, TimeProvider reloj, ILogger<ServicioEspacios> log)
{
    public const string Plantilla = "plantilla";
    public const int Maximo = 150;
    public static readonly TimeSpan Vigencia = TimeSpan.FromHours(2);

    /// <summary>Con la demo llena solo se recicla un espacio que lleve este tiempo sin uso.</summary>
    private static readonly TimeSpan InactividadMinima = TimeSpan.FromMinutes(20);

    private readonly ConcurrentDictionary<string, DateTimeOffset> usos = new();
    private readonly SemaphoreSlim turno = new(1, 1);

    private string Carpeta => Path.Combine(
        Path.GetDirectoryName(Path.GetFullPath(ConfiguracionBaseDatos.RutaSqlite(config)))!, "espacios");

    /// <summary>Sin pool: el archivo queda libre para borrarlo apenas termina la solicitud.</summary>
    public string Cadena(string id) => $"Data Source={Ruta(id)};Default Timeout=30;Pooling=False";

    /// <summary>
    /// Al arrancar se borran las copias de la ejecución anterior; el nombre de
    /// los archivos es fijo, así que nunca se toca otra cosa.
    /// </summary>
    public void Vaciar()
    {
        usos.Clear();
        Directory.CreateDirectory(Carpeta);
        foreach (var archivo in Directory.EnumerateFiles(Carpeta, "*.db*"))
        {
            var id = Path.GetFileName(archivo).Split('.')[0];
            if (id == Plantilla || EsId(id))
            {
                Borrar(archivo);
            }
        }
    }

    public async Task<string> CrearAsync(CancellationToken ct = default)
    {
        await turno.WaitAsync(ct);
        try
        {
            Reciclar();
            var id = RandomNumberGenerator.GetHexString(32, lowercase: true);
            File.Copy(Ruta(Plantilla), Ruta(id));
            usos[id] = reloj.GetUtcNow();
            return id;
        }
        finally
        {
            turno.Release();
        }
    }

    /// <summary>Indica si el espacio sigue vigente y, si es así, renueva su plazo.</summary>
    public bool Usar(string? id)
    {
        var ahora = reloj.GetUtcNow();
        if (id is null || !usos.TryGetValue(id, out var ultimo) || ahora - ultimo >= Vigencia)
        {
            return false;
        }

        // Si otra solicitud del mismo visitante lo renovó en paralelo, su marca ya sirve.
        usos.TryUpdate(id, ahora, ultimo);
        return true;
    }

    public void Eliminar(string id)
    {
        if (usos.TryRemove(id, out _))
        {
            foreach (var sufijo in new[] { "", "-journal", "-wal", "-shm" })
            {
                Borrar(Ruta(id) + sufijo);
            }
        }
    }

    private void Reciclar()
    {
        var ahora = reloj.GetUtcNow();
        foreach (var (id, _) in usos.Where(u => ahora - u.Value >= Vigencia))
        {
            Eliminar(id);
        }

        if (usos.Count < Maximo)
        {
            return;
        }

        var masAntiguo = usos.MinBy(u => u.Value);
        if (ahora - masAntiguo.Value < InactividadMinima)
        {
            throw new EspaciosAgotadosException();
        }

        Eliminar(masAntiguo.Key);
    }

    private string Ruta(string id)
    {
        if (id != Plantilla && !EsId(id))
        {
            throw new ArgumentException("Identificador de espacio no válido.", nameof(id));
        }

        return Path.Combine(Carpeta, id + ".db");
    }

    private static bool EsId(string id) => id.Length == 32 && id.All(char.IsAsciiHexDigitLower);

    private void Borrar(string ruta)
    {
        try
        {
            File.Delete(ruta);
        }
        catch (IOException ex)
        {
            // Una solicitud en curso aún lo usa; se limpia en el próximo arranque.
            log.LogInformation(ex, "No se pudo borrar un espacio de práctica en uso.");
        }
    }
}

public sealed class EspaciosAgotadosException()
    : Dominio.ReglaInventarioException("La demo está en su máximo de visitantes. Intenta de nuevo en unos minutos.");

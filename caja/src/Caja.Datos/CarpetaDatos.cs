using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

/// <summary>Ubicación de los datos, siempre aparte del programa: actualizarlo o borrarlo no toca nada de esto.</summary>
public sealed class CarpetaDatos
{
    public const string Variable = "CAJA_DATOS";

    public CarpetaDatos(string raiz)
    {
        Raiz = Path.GetFullPath(raiz);
        Directory.CreateDirectory(Raiz);
    }

    public string Raiz { get; }
    public string Base => Path.Combine(Raiz, "caja.db");
    public string Respaldos => Path.Combine(Raiz, "respaldos");
    public string Registros => Path.Combine(Raiz, "registros");
    public CarpetaDatos Practica => new(Path.Combine(Raiz, "practica"));

    /// <summary>Orden: parámetro --datos, variable CAJA_DATOS y, si no hay nada, la carpeta del usuario de Windows.</summary>
    public static string Elegir(string? parametro) =>
        FirstNonEmpty(parametro, Environment.GetEnvironmentVariable(Variable))
        ?? DelUsuario(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));

    /// <summary>
    /// La app se llamó «Caja de Barrio». Quien ya tenía datos con ese nombre los sigue usando donde están:
    /// no se mueven ni se copian, así no pueden quedar dos negocios a medias.
    /// </summary>
    internal static string DelUsuario(string local)
    {
        var (nueva, anterior) = (Path.Combine(local, "Caja"), Path.Combine(local, "Caja de Barrio"));
        return !TieneDatos(nueva) && TieneDatos(anterior) ? anterior : nueva;
    }

    /// <summary>Si hay un negocio en las dos carpetas no se elige en silencio: se dice cuál se está usando.</summary>
    public string? AvisoDosCarpetas()
    {
        var local = Path.GetDirectoryName(Raiz);
        if (local is null || !string.Equals(Path.GetFileName(Raiz), "Caja", StringComparison.OrdinalIgnoreCase)) return null;
        var anterior = Path.Combine(local, "Caja de Barrio");
        return TieneDatos(anterior) ? $"También hay datos de la versión anterior en {anterior}. Esta ventana usa los de {Raiz}." : null;
    }

    public bool HayRespaldos => Directory.Exists(Respaldos) && Directory.EnumerateFiles(Respaldos, "caja_*.db").Any();

    /// <summary>
    /// Una base sin dueño no cuenta: la app la crea apenas muestra el primer uso, aunque nadie lo termine. Una que no
    /// abre sí cuenta, porque puede ser un negocio dañado que hay que recuperar.
    /// </summary>
    private static bool TieneDatos(string raiz)
    {
        if (!Directory.Exists(raiz)) return false;
        var carpeta = new CarpetaDatos(raiz);
        if (carpeta.HayRespaldos) return true;
        if (!File.Exists(carpeta.Base)) return false;
        try
        {
            using var cn = new SqliteConnection(BaseDatos.CadenaConexion(carpeta.Base, SqliteOpenMode.ReadOnly, pooling: false));
            cn.Open();
            return cn.Escalar<long>("SELECT count(*) FROM usuarios WHERE rol = 'Dueno' AND activo = 1") > 0;
        }
        catch (SqliteException) { return true; }
    }

    /// <summary>
    /// Una sola carpeta por rubro para la demostración, sin importar qué copia del programa se abra: dos copias
    /// con datos aparte y el mismo negocio ficticio se confunden. Va en la carpeta personal, fuera de AppData,
    /// para que un programa que abra la app desde un entorno aislado vea los mismos datos.
    /// </summary>
    public static string DeDemostracion(Rubro rubro) =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Caja-demo", rubro.ToString().ToLowerInvariant());

    private static string? FirstNonEmpty(params string?[] opciones) => opciones.FirstOrDefault(o => !string.IsNullOrWhiteSpace(o));
}

/// <summary>
/// Una sola app abierta por carpeta de datos. Usa un archivo tomado en exclusiva: funciona también entre
/// dos usuarios de Windows y se libera solo si el programa se cae.
/// </summary>
public sealed class CandadoInstancia : IDisposable
{
    private readonly FileStream _archivo;

    private CandadoInstancia(FileStream archivo) => _archivo = archivo;

    public static CandadoInstancia? Tomar(CarpetaDatos carpeta)
    {
        try
        {
            return new CandadoInstancia(new FileStream(Path.Combine(carpeta.Raiz, "en-uso.lock"),
                FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose));
        }
        catch (IOException)
        {
            return null;
        }
    }

    public void Dispose() => _archivo.Dispose();
}

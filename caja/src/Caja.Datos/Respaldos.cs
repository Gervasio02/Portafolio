using System.Globalization;
using System.Text.RegularExpressions;
using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

public enum MotivoRespaldo { Diario, Cierre, Manual, AntesDeActualizar, AntesDeRecuperar, AntesDeImportar }

public sealed record ArchivoRespaldo(string Ruta, DateTime Fecha, MotivoRespaldo Motivo, long Bytes, bool SegundaCarpeta);

/// <param name="AvisoSegundaCarpeta">El respaldo principal quedó bien, pero la copia externa no.</param>
public sealed record ResultadoRespaldo(string Ruta, string? AvisoSegundaCarpeta);

public sealed record ContenidoRespaldo(string Ruta, string Negocio, DateTime? UltimaVenta, long Ventas, long Productos, IReadOnlyList<Usuario> Duenos, bool EsDemostracion);

/// <summary>
/// Copias hechas con el mecanismo de respaldo de SQLite, que es seguro con la app en uso. Cada copia se
/// revisa completa antes de darla por buena: un respaldo dañado se descarta y se avisa.
/// </summary>
public sealed partial class ServicioRespaldos(BaseDatos bd, CarpetaDatos carpeta, ServicioAjustes ajustes)
{
    public const long EspacioMinimo = 200L * 1024 * 1024;
    private readonly Lock _uno = new();

    [GeneratedRegex(@"^caja_(?<id>[0-9a-f]{8})_(?<f>\d{4}-\d{2}-\d{2}_\d{6})_(?<m>[A-Za-z]+)\.db$")]
    private static partial Regex Nombre();

    public ResultadoRespaldo Respaldar(MotivoRespaldo motivo, Operador? quien = null)
    {
        lock (_uno)
        {
            var id = ajustes.Identificador();
            var ruta = Copiar(bd, carpeta.Respaldos, id, motivo);
            AnotarFecha(bd.Ahora);
            Rotar(carpeta.Respaldos, id, bd.Ahora);
            string? aviso = null;
            if (ajustes.Obtener(ServicioAjustes.RutaSegundoRespaldo) is { Length: > 0 } segunda)
            {
                try { CopiarASegunda(ruta, segunda, id, bd.Ahora); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or BaseInutilizableException or SqliteException)
                {
                    aviso = $"El respaldo quedó en este computador, pero no se pudo copiar a «{segunda}». Revisa que el pendrive o la carpeta estén conectados.";
                }
            }
            if (quien is not null) bd.Escribir(cn => Acceso.Anotar(cn, bd.Ahora, quien, "Respaldo", motivo.ToString()));
            return new ResultadoRespaldo(ruta, aviso);
        }

        void AnotarFecha(DateTime ahora) =>
            bd.Escribir(cn => ServicioAjustes.Guardar(cn, ServicioAjustes.UltimoRespaldo, Fechas.AMilis(ahora).ToString(CultureInfo.InvariantCulture)));
    }

    /// <summary>Espera el respaldo en curso: la app no suelta los datos con una copia a medio hacer.</summary>
    internal void Esperar()
    {
        if (_uno.TryEnter(TimeSpan.FromSeconds(10))) _uno.Exit();
    }

    /// <summary>Respaldo de antes de actualizar: la base aún tiene el esquema anterior, por eso no usa los ajustes.</summary>
    public static void RespaldarAntesDeMigrar(BaseDatos bd, CarpetaDatos carpeta)
    {
        var id = bd.Leer(cn => cn.Escalar<string>("SELECT valor FROM ajustes WHERE clave = 'negocio.id'")) ?? "00000000";
        Copiar(bd, carpeta.Respaldos, id, MotivoRespaldo.AntesDeActualizar);
    }

    private static string Copiar(BaseDatos bd, string destino, string id, MotivoRespaldo motivo)
    {
        Directory.CreateDirectory(destino);
        var final = Path.Combine(destino, $"caja_{id}_{bd.Ahora.ToString("yyyy-MM-dd_HHmmss", CultureInfo.InvariantCulture)}_{motivo}.db");
        var temporal = final + ".parcial";
        BorrarParciales(destino, id);
        try
        {
            bd.Leer(origen =>
            {
                using var copia = new SqliteConnection(BaseDatos.CadenaConexion(temporal, SqliteOpenMode.ReadWriteCreate, pooling: false));
                copia.Open();
                origen.BackupDatabase(copia);
                // Sin WAL, el respaldo es un solo archivo que se puede llevar a cualquier parte.
                copia.Ejecutar("PRAGMA journal_mode=DELETE");
                return true;
            });
            ExigirIntegra(temporal);
            File.Move(temporal, final, overwrite: true);
            return final;
        }
        catch
        {
            try { File.Delete(temporal); } catch (IOException) { }
            throw;
        }
    }

    private static void ExigirIntegra(string ruta)
    {
        try
        {
            using var cn = AbrirSoloLectura(ruta);
            if (cn.Escalar<string>("PRAGMA integrity_check(1)") != "ok" || cn.Consultar("PRAGMA foreign_key_check", _ => 1).Count > 0)
                throw new BaseInutilizableException("El respaldo salió dañado y se descartó. Prueba de nuevo; si se repite, el disco puede estar fallando.");
        }
        catch (SqliteException ex) when (ex.SqliteErrorCode is 11 or 26)
        {
            throw new BaseInutilizableException("El archivo está dañado o no es un respaldo.", ex);
        }
    }

    private static SqliteConnection AbrirSoloLectura(string ruta)
    {
        var cn = new SqliteConnection(BaseDatos.CadenaConexion(ruta, SqliteOpenMode.ReadOnly, pooling: false));
        try
        {
            cn.Open();
            cn.Ejecutar("PRAGMA trusted_schema=OFF");
            return cn;
        }
        catch
        {
            cn.Dispose();
            throw;
        }
    }

    /// <summary>Restos de una copia que se cortó: no sirven, ocupan espacio y tienen datos de clientes.</summary>
    private static void BorrarParciales(string carpeta, string id)
    {
        foreach (var resto in Directory.EnumerateFiles(carpeta, $"caja_{id}_*.db.parcial"))
            try { File.Delete(resto); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    private static void CopiarASegunda(string ruta, string segunda, string id, DateTime ahora)
    {
        if (!Directory.Exists(segunda)) throw new DirectoryNotFoundException();
        var final = Path.Combine(segunda, Path.GetFileName(ruta));
        var temporal = final + ".parcial";
        BorrarParciales(segunda, id);
        try
        {
            File.Copy(ruta, temporal, overwrite: true);
            ExigirIntegra(temporal);
            File.Move(temporal, final, overwrite: true);
        }
        catch
        {
            BorrarParciales(segunda, id);
            throw;
        }
        Rotar(segunda, id, ahora);
    }

    /// <summary>La segunda carpeta tiene que estar fuera de la carpeta de datos: si no, se pierden juntas.</summary>
    public void ElegirSegundaCarpeta(Operador quien, string? ruta)
    {
        if (!string.IsNullOrWhiteSpace(ruta))
        {
            ruta = Path.GetFullPath(ruta);
            if ((ruta + Path.DirectorySeparatorChar).StartsWith(carpeta.Raiz + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                throw new ReglaException("Elige una carpeta distinta de la de la app, idealmente en un pendrive o en la nube.");
            var prueba = Path.Combine(ruta, $"prueba-{Guid.NewGuid():N}.tmp");
            File.WriteAllText(prueba, "");
            File.Delete(prueba);
        }
        ajustes.Poner(quien, ServicioAjustes.RutaSegundoRespaldo, ruta ?? "");
    }

    /// <summary>
    /// Quedan los 20 últimos de los dos días más recientes, uno por día de los últimos 30 días con respaldo, uno
    /// por mes de los últimos 12 meses y los 5 últimos hechos antes de recuperar o actualizar. Se cuentan días
    /// con respaldo, no días del calendario: si el reloj del computador salta, no se borra nada de más. Lo que
    /// tenga fecha futura (el reloj estuvo o está mal) no se toca. Solo mira archivos de este negocio.
    /// </summary>
    internal static void Rotar(string carpeta, string id, DateTime ahora)
    {
        var todos = Listar(carpeta, false, id).Where(r => r.Fecha <= ahora.AddMinutes(1)).ToList();
        var porDia = todos.GroupBy(r => r.Fecha.Date).ToList();
        var quedan = new HashSet<string>();
        quedan.UnionWith(porDia.Take(2).SelectMany(g => g).Take(20).Select(r => r.Ruta));
        quedan.UnionWith(porDia.Take(30).Select(g => g.First().Ruta));
        quedan.UnionWith(todos.GroupBy(r => (r.Fecha.Year, r.Fecha.Month)).Take(12).Select(g => g.First().Ruta));
        quedan.UnionWith(todos.Where(r => r.Motivo is MotivoRespaldo.AntesDeRecuperar or MotivoRespaldo.AntesDeActualizar).Take(5).Select(r => r.Ruta));
        foreach (var r in todos.Where(r => !quedan.Contains(r.Ruta)))
            try { File.Delete(r.Ruta); } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    private static List<ArchivoRespaldo> Listar(string carpeta, bool segunda, string? id = null)
    {
        if (!Directory.Exists(carpeta)) return [];
        var salida = new List<ArchivoRespaldo>();
        foreach (var ruta in Directory.EnumerateFiles(carpeta, "caja_*.db"))
        {
            var m = Nombre().Match(Path.GetFileName(ruta));
            if (!m.Success || (id is not null && m.Groups["id"].Value != id)) continue;
            if (!DateTime.TryParseExact(m.Groups["f"].Value, "yyyy-MM-dd_HHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out var fecha)) continue;
            if (!Enum.TryParse<MotivoRespaldo>(m.Groups["m"].Value, out var motivo)) continue;
            var archivo = new FileInfo(ruta);
            if (!archivo.Exists) continue; // se borró mientras se leía la carpeta
            salida.Add(new ArchivoRespaldo(ruta, fecha, motivo, archivo.Length, segunda));
        }
        return [.. salida.OrderByDescending(r => r.Fecha)];
    }

    /// <summary>Respaldos de la carpeta de la app. Sirve también cuando la base no abre.</summary>
    public static IReadOnlyList<ArchivoRespaldo> ListarEn(CarpetaDatos carpeta) => Listar(carpeta.Respaldos, false);

    public IReadOnlyList<ArchivoRespaldo> Listar()
    {
        var segunda = ajustes.Obtener(ServicioAjustes.RutaSegundoRespaldo);
        return [.. Listar(carpeta.Respaldos, false).Concat(string.IsNullOrEmpty(segunda) ? [] : Listar(segunda, true)).OrderByDescending(r => r.Fecha)];
    }

    public DateTime? Ultimo() => long.TryParse(ajustes.Obtener(ServicioAjustes.UltimoRespaldo), out var milis) ? Fechas.DesdeMilis(milis) : null;

    public bool TocaHoy() => Ultimo() is not { } ultimo || ultimo.Date != bd.Ahora.Date;

    /// <summary>Aviso si al disco le queda poco espacio para guardar ventas y respaldos.</summary>
    public static string? AvisoEspacio(CarpetaDatos carpeta, long? libre = null)
    {
        try { libre ??= new DriveInfo(Path.GetPathRoot(carpeta.Raiz)!).AvailableFreeSpace; }
        catch (Exception ex) when (ex is ArgumentException or IOException) { return null; }
        return libre >= EspacioMinimo ? null
            : $"Al disco le quedan solo {libre / (1024 * 1024)} MB. Borra archivos que no uses o vacía la papelera para no quedar sin poder vender.";
    }

    // ---------- Recuperar ----------

    /// <summary>Revisa un archivo cualquiera sin confiar en él: formato, daño, versión, esquema y que no sea de práctica.</summary>
    public static ContenidoRespaldo Examinar(string ruta)
    {
        if (!File.Exists(ruta)) throw new ReglaException("Ese archivo ya no está. Revisa que el pendrive siga conectado.");
        ExigirIntegra(ruta);
        using var cn = AbrirSoloLectura(ruta);
        if (cn.Escalar<int>("PRAGMA application_id") != Esquema.IdAplicacion)
            throw new BaseInutilizableException("Ese archivo no es un respaldo de Caja.");
        var version = cn.Escalar<int>("PRAGMA user_version");
        if (version > Esquema.VersionActual)
            throw new BaseInutilizableException("Ese respaldo es de una versión más nueva de Caja. Actualiza el programa y vuelve a intentarlo.");
        if (version < 1 || !Huella(cn).SequenceEqual(HuellaEsperada(version)))
            throw new BaseInutilizableException("Ese respaldo fue modificado por fuera de la app y no es seguro usarlo.");
        if (ServicioAjustes.Leer(cn, "modo") == nameof(ModoBase.Practica))
            throw new BaseInutilizableException("Ese archivo es del modo práctica. Elige un respaldo del negocio.");

        var ultima = cn.Escalar<long?>("SELECT max(fecha) FROM ventas");
        return new ContenidoRespaldo(ruta, ServicioAjustes.Leer(cn, "negocio.nombre") ?? "Sin nombre",
            ultima is { } u ? Fechas.DesdeMilis(u) : null,
            cn.Escalar<long>("SELECT count(*) FROM ventas"), cn.Escalar<long>("SELECT count(*) FROM productos WHERE activo = 1"),
            cn.Consultar("SELECT id, nombre FROM usuarios WHERE rol = 'Dueno' AND activo = 1 ORDER BY nombre", f => new Usuario(f.Largo("id"), f.Texto("nombre"), Rol.Dueno, true)),
            ServicioAjustes.Leer(cn, ServicioAjustes.PerfilesDemo) is not null);
    }

    /// <summary>Tablas, índices y triggers tal como quedaron escritos. Un trigger agregado por fuera cambia la huella.</summary>
    private static List<string> Huella(SqliteConnection cn) =>
        cn.Consultar("SELECT type || ' ' || name || ' ' || coalesce(sql, '') AS linea FROM sqlite_master WHERE NOT (type IN ('table', 'index') AND substr(name, 1, 7) = 'sqlite_') ORDER BY type, name", f => f.Texto("linea"));

    private static List<string> HuellaEsperada(int version)
    {
        using var cn = new SqliteConnection("Data Source=:memory:");
        cn.Open();
        foreach (var m in Esquema.Migraciones.Where(m => m.Version <= version)) cn.Guion(m.Sql);
        return Huella(cn);
    }

    /// <summary>
    /// Con la base actual dañada no hay dónde revisar el PIN, así que se compara con el dueño guardado en el
    /// propio respaldo.
    /// </summary>
    public static bool PinDeDuenoEnRespaldo(string ruta, long duenoId, string pin)
    {
        using var cn = AbrirSoloLectura(ruta);
        return cn.Uno("SELECT * FROM usuarios WHERE id = $id AND rol = 'Dueno' AND activo = 1",
            f => new ClaveGuardada(f.Bytes("pin_hash"), f.Bytes("pin_sal"), f.Entero("pin_iteraciones")), ("id", duenoId))?.Coincide(pin) == true;
    }

    /// <summary>Reemplaza los datos actuales por los del respaldo. Antes guarda una copia de lo que hay.</summary>
    public void Recuperar(Operador quien, string ruta)
    {
        bd.Leer(cn => { Acceso.Exigir(cn, quien, Permiso.Restaurar); return true; });
        var nueva = Preparar(carpeta, ruta, ajustes.Obtener(ServicioAjustes.PerfilesDemo) is not null);
        try
        {
            Respaldar(MotivoRespaldo.AntesDeRecuperar);
            // La segunda carpeta la decide este computador, no el archivo que se trae.
            PonerSegundaCarpeta(nueva, ajustes.Obtener(ServicioAjustes.RutaSegundoRespaldo));
            bd.Reemplazar(actual => File.Replace(nueva, actual, null, ignoreMetadataErrors: true));
        }
        finally { File.Delete(nueva); }
        bd.Escribir(cn => Acceso.Anotar(cn, bd.Ahora, null, "Respaldo recuperado", Path.GetFileName(ruta)));
    }

    /// <summary>Para cuando no hay base o no abre: aparta los archivos dañados (no los borra) y pone el respaldo.</summary>
    /// <param name="enDemostracion">Si la app se abrió como demostración: solo entonces se acepta un respaldo de datos ficticios.</param>
    public static void RecuperarSinBase(CarpetaDatos carpeta, string ruta, TimeProvider reloj, bool enDemostracion = false)
    {
        var nueva = Preparar(carpeta, ruta, enDemostracion);
        var apartados = Path.Combine(carpeta.Raiz, $"apartados_{reloj.GetLocalNow():yyyy-MM-dd_HHmmss}");
        var movidos = new Stack<string>();
        try
        {
            PonerSegundaCarpeta(nueva, null);
            foreach (var sufijo in new[] { "", "-wal", "-shm" })
            {
                if (!File.Exists(carpeta.Base + sufijo)) continue;
                Directory.CreateDirectory(apartados);
                File.Move(carpeta.Base + sufijo, Path.Combine(apartados, "caja.db" + sufijo));
                movidos.Push(sufijo);
            }
            File.Move(nueva, carpeta.Base);
        }
        catch
        {
            // A medias sería peor que antes: todo vuelve a su lugar y se puede reintentar.
            while (movidos.TryPop(out var sufijo)) File.Move(Path.Combine(apartados, "caja.db" + sufijo), carpeta.Base + sufijo);
            if (Directory.Exists(apartados)) Directory.Delete(apartados);
            File.Delete(nueva);
            throw;
        }
        using var bd = BaseDatos.Abrir(carpeta.Base, reloj);
        bd.Escribir(cn => Acceso.Anotar(cn, bd.Ahora, null, "Respaldo recuperado", Path.GetFileName(ruta)));
    }

    private static void PonerSegundaCarpeta(string baseNueva, string? segunda)
    {
        using var cn = new SqliteConnection(BaseDatos.CadenaConexion(baseNueva, SqliteOpenMode.ReadWrite, pooling: false));
        cn.Open();
        ServicioAjustes.Guardar(cn, ServicioAjustes.RutaSegundoRespaldo, segunda ?? "");
    }

    /// <summary>Copia el respaldo a la carpeta de datos, lo revisa ahí mismo y lo deja en la versión actual.</summary>
    private static string Preparar(CarpetaDatos carpeta, string ruta, bool enDemostracion)
    {
        var nueva = Path.Combine(carpeta.Raiz, "recuperando.db");
        File.Copy(ruta, nueva, overwrite: true);
        try
        {
            // Mezclarlos dejaría un negocio real con los PIN a la vista, o ventas reales en la carpeta de la demostración.
            if (Examinar(nueva).EsDemostracion != enDemostracion)
                throw new ReglaException(enDemostracion ? "Ese respaldo es de un negocio real y esta es la demostración. Ábrelo desde tu negocio."
                    : "Ese respaldo es de la demostración, con datos inventados. No sirve para tu negocio.");
            using (var bd = BaseDatos.Abrir(nueva))
                bd.Leer(cn => cn.Ejecutar("PRAGMA wal_checkpoint(TRUNCATE)"));
            using var cierre = new SqliteConnection(BaseDatos.CadenaConexion(nueva, SqliteOpenMode.ReadWrite, pooling: false));
            cierre.Open();
            cierre.Ejecutar("PRAGMA journal_mode=DELETE");
            return nueva;
        }
        catch
        {
            File.Delete(nueva);
            throw;
        }
    }
}

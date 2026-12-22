using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

/// <summary>La base no se puede usar: está dañada, es de otra app o de una versión más nueva.</summary>
public sealed class BaseInutilizableException(string mensaje, Exception? causa = null) : Exception(mensaje, causa);

/// <summary>
/// Acceso a la base. Hay un solo escritor a la vez y cada operación completa va en una transacción:
/// o queda todo, o no queda nada. Se usa WAL con synchronous=FULL para resistir cortes de luz.
/// </summary>
public sealed class BaseDatos : IDisposable
{
    private readonly ReaderWriterLockSlim _reemplazo = new(LockRecursionPolicy.SupportsRecursion);
    private readonly Lock _escritura = new();
    private readonly string _conexion;

    static BaseDatos() => SQLitePCL.Batteries_V2.Init();

    private BaseDatos(string ruta, TimeProvider reloj)
    {
        Ruta = ruta;
        Reloj = reloj;
        _conexion = CadenaConexion(ruta, SqliteOpenMode.ReadWriteCreate, pooling: true);
    }

    public string Ruta { get; }
    public TimeProvider Reloj { get; }
    public DateTime Ahora => Reloj.GetLocalNow().DateTime;

    /// <summary>Abre (o crea) la base y la deja en la versión actual.</summary>
    /// <param name="antesDeMigrar">Se llama con la base todavía sin tocar, para respaldarla.</param>
    public static BaseDatos Abrir(string ruta, TimeProvider? reloj = null, Action<BaseDatos>? antesDeMigrar = null,
        IReadOnlyList<Migracion>? migraciones = null)
    {
        migraciones ??= Esquema.Migraciones;
        var nueva = !File.Exists(ruta) || new FileInfo(ruta).Length == 0;
        var bd = new BaseDatos(ruta, reloj ?? TimeProvider.System);
        try
        {
            if (!nueva) bd.Revisar(migraciones[^1].Version);
            var version = bd.Leer(cn => cn.Escalar<int>("PRAGMA user_version"));
            if (version < migraciones[^1].Version)
            {
                if (!nueva) antesDeMigrar?.Invoke(bd);
                bd.Migrar(version, migraciones);
            }
            return bd;
        }
        catch (Exception ex)
        {
            bd.Dispose();
            if (ex is SqliteException { SqliteErrorCode: 11 or 26 })
                throw new BaseInutilizableException("El archivo con los datos está dañado.", ex);
            throw;
        }
    }

    internal static string CadenaConexion(string ruta, SqliteOpenMode modo, bool pooling) => new SqliteConnectionStringBuilder
    {
        DataSource = ruta,
        Mode = modo,
        ForeignKeys = true,
        Pooling = pooling,
        DefaultTimeout = 15,
    }.ToString();

    /// <summary>
    /// Mientras se cierra la última conexión, SQLite reserva el archivo un instante y a veces no respeta la espera:
    /// se insiste, para no mostrar como dañada una base que solo estaba ocupada.
    /// </summary>
    private SqliteConnection Conectar()
    {
        for (var intento = 1; ; intento++)
        {
            try { return Preparar(); }
            catch (SqliteException ex) when (ex.SqliteErrorCode == 5 && intento < 5) { Thread.Sleep(50 * intento); }
        }
    }

    private SqliteConnection Preparar()
    {
        var cn = new SqliteConnection(_conexion);
        try
        {
            cn.Open();
            // busy_timeout va primero: si no, lo que sigue falla al tiro cuando la base está ocupada.
            // trusted_schema=OFF: una base restaurada no puede ejecutar funciones desde su esquema.
            cn.Guion("PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;");
            return cn;
        }
        catch
        {
            cn.Dispose(); // si quedara abierta, una base dañada no se podría apartar para poner el respaldo
            throw;
        }
    }

    private void Revisar(int versionPrograma)
    {
        Leer(cn =>
        {
            if (cn.Escalar<int>("PRAGMA application_id") != Esquema.IdAplicacion)
                throw new BaseInutilizableException("El archivo de datos no es de esta app.");
            if (cn.Escalar<int>("PRAGMA user_version") > versionPrograma)
                throw new BaseInutilizableException(
                    "Estos datos se guardaron con una versión más nueva de Caja. Abre la versión más reciente del programa.");
            if (cn.Escalar<string>("PRAGMA quick_check(1)") != "ok")
                throw new BaseInutilizableException("El archivo con los datos está dañado.");
            return true;
        });
    }

    private void Migrar(int desde, IReadOnlyList<Migracion> migraciones)
    {
        foreach (var m in migraciones.Where(m => m.Version > desde).OrderBy(m => m.Version))
            Escribir(cn =>
            {
                cn.Guion(m.Sql);
                cn.Guion($"PRAGMA application_id={Esquema.IdAplicacion}; PRAGMA user_version={m.Version};");
                if (cn.Consultar("PRAGMA foreign_key_check", _ => 1).Count > 0)
                    throw new InvalidOperationException($"La migración {m.Version} dejó referencias rotas.");
            });
    }

    public T Leer<T>(Func<SqliteConnection, T> consulta)
    {
        _reemplazo.EnterReadLock();
        try
        {
            using var cn = Conectar();
            return consulta(cn);
        }
        finally { _reemplazo.ExitReadLock(); }
    }

    public T Escribir<T>(Func<SqliteConnection, T> accion)
    {
        _reemplazo.EnterReadLock();
        try
        {
            lock (_escritura)
            {
                using var cn = Conectar();
                cn.Ejecutar("BEGIN IMMEDIATE");
                try
                {
                    var resultado = accion(cn);
                    cn.Ejecutar("COMMIT");
                    return resultado;
                }
                catch
                {
                    // Si SQLite ya deshizo la transacción por su cuenta (disco lleno), ROLLBACK falla: da lo mismo.
                    try { cn.Ejecutar("ROLLBACK"); } catch (SqliteException) { }
                    throw;
                }
            }
        }
        finally { _reemplazo.ExitReadLock(); }
    }

    public void Escribir(Action<SqliteConnection> accion) => Escribir(cn => { accion(cn); return true; });

    /// <summary>Detiene todo acceso, cierra las conexiones y deja cambiar el archivo por otro.</summary>
    internal void Reemplazar(Action<string> cambio)
    {
        _reemplazo.EnterWriteLock();
        try
        {
            using (var cn = Conectar()) cn.Ejecutar("PRAGMA wal_checkpoint(TRUNCATE)");
            SoltarConexiones();
            cambio(Ruta);
        }
        finally { _reemplazo.ExitWriteLock(); }
    }

    private void SoltarConexiones()
    {
        using var cn = new SqliteConnection(_conexion);
        SqliteConnection.ClearPool(cn);
    }

    public void Dispose() => SoltarConexiones();
}

/// <summary>Traduce fallas del almacenamiento a algo que la persona pueda resolver.</summary>
public static class FallaAlmacenamiento
{
    public static string? Explicar(Exception ex) => ex switch
    {
        SqliteException { SqliteErrorCode: 13 } => "No queda espacio en el disco y no se pudo guardar. Borra archivos que no uses o vacía la papelera, y vuelve a intentarlo.",
        SqliteException { SqliteErrorCode: 11 or 26 } => "El archivo con los datos está dañado. Cierra la app y ábrela de nuevo para recuperar el último respaldo.",
        SqliteException { SqliteErrorCode: 8 } => "Windows no deja escribir en la carpeta de datos. Revisa los permisos de la carpeta.",
        SqliteException { SqliteErrorCode: 10 } => "El disco no respondió y no se pudo guardar. Vuelve a intentarlo; si se repite, haz un respaldo en un pendrive.",
        SqliteException { SqliteErrorCode: 5 or 6 } => "Los datos están ocupados en este momento. Espera unos segundos y vuelve a intentarlo.",
        UnauthorizedAccessException => "Windows no deja escribir en esa carpeta. Elige otra o revisa los permisos.",
        IOException io when (io.HResult & 0xFFFF) is 112 or 39 => "No queda espacio en el disco. Borra archivos que no uses y vuelve a intentarlo.",
        IOException => "No se pudo leer o guardar el archivo. Revisa que no esté abierto en otro programa y que el disco siga conectado.",
        BaseInutilizableException b => b.Message,
        _ => null,
    };
}

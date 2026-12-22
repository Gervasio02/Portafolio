using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

/// <summary>Atajos sobre ADO.NET. Todos los valores viajan como parámetros; nunca se pega texto del usuario en el SQL.</summary>
internal static class Sql
{
    public static int Ejecutar(this SqliteConnection cn, string sql, params (string Nombre, object? Valor)[] valores)
    {
        using var cmd = Crear(cn, sql, valores);
        return cmd.ExecuteNonQuery();
    }

    /// <summary>
    /// Ejecuta varias instrucciones seguidas y falla en la primera mala. ExecuteNonQuery no sirve para esto: se
    /// detiene en silencio en la primera que devuelve columnas, como un PRAGMA o un ALTER TABLE.
    /// </summary>
    public static void Guion(this SqliteConnection cn, string sql) =>
        SqliteException.ThrowExceptionForRC(SQLitePCL.raw.sqlite3_exec(cn.Handle, sql), cn.Handle);

    /// <summary>Inserta y devuelve el id asignado.</summary>
    public static long Insertar(this SqliteConnection cn, string sql, params (string Nombre, object? Valor)[] valores)
    {
        using var cmd = Crear(cn, sql + " RETURNING id", valores);
        return (long)cmd.ExecuteScalar()!;
    }

    public static T? Escalar<T>(this SqliteConnection cn, string sql, params (string Nombre, object? Valor)[] valores)
    {
        using var cmd = Crear(cn, sql, valores);
        var valor = cmd.ExecuteScalar();
        if (valor is null or DBNull) return default;
        var tipo = Nullable.GetUnderlyingType(typeof(T)) ?? typeof(T);
        return (T)Convert.ChangeType(valor, tipo, CultureInfo.InvariantCulture);
    }

    public static List<T> Consultar<T>(this SqliteConnection cn, string sql, Func<Fila, T> leer, params (string Nombre, object? Valor)[] valores)
    {
        using var cmd = Crear(cn, sql, valores);
        using var lector = cmd.ExecuteReader();
        var fila = new Fila(lector);
        var salida = new List<T>();
        while (lector.Read()) salida.Add(leer(fila));
        return salida;
    }

    public static T? Uno<T>(this SqliteConnection cn, string sql, Func<Fila, T> leer, params (string Nombre, object? Valor)[] valores)
        where T : class =>
        cn.Consultar(sql, leer, valores).FirstOrDefault();

    private static SqliteCommand Crear(SqliteConnection cn, string sql, (string Nombre, object? Valor)[] valores)
    {
        var cmd = cn.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (nombre, valor) in valores)
            cmd.Parameters.AddWithValue("$" + nombre, valor switch
            {
                null => DBNull.Value,
                Enum e => e.ToString(),
                bool b => b ? 1L : 0L,
                DateTime f => Fechas.AMilis(f),
                DateOnly d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                _ => valor,
            });
        return cmd;
    }
}

/// <summary>Lectura de una fila por nombre de columna, sin conversiones a coma flotante.</summary>
internal sealed class Fila(SqliteDataReader lector)
{
    private int Col(string nombre) => lector.GetOrdinal(nombre);
    public long Largo(string c) => lector.GetInt64(Col(c));
    public long? LargoONulo(string c) => lector.IsDBNull(Col(c)) ? null : lector.GetInt64(Col(c));
    public int Entero(string c) => checked((int)Largo(c));
    public string Texto(string c) => lector.GetString(Col(c));
    public string? TextoONulo(string c) => lector.IsDBNull(Col(c)) ? null : lector.GetString(Col(c));
    public bool Si(string c) => Largo(c) != 0;
    public byte[] Bytes(string c) => (byte[])lector.GetValue(Col(c));
    public T Enumerado<T>(string c) where T : struct, Enum => Enum.Parse<T>(Texto(c));
    public DateTime Fecha(string c) => Fechas.DesdeMilis(Largo(c));
    public DateTime? FechaONula(string c) => LargoONulo(c) is { } m ? Fechas.DesdeMilis(m) : null;
    public DateOnly Dia(string c) => DateOnly.ParseExact(Texto(c), "yyyy-MM-dd", CultureInfo.InvariantCulture);
}

/// <summary>Los instantes se guardan en milisegundos UTC y se muestran en la hora del computador.</summary>
internal static class Fechas
{
    public static long AMilis(DateTime fecha) => new DateTimeOffset(fecha.ToUniversalTime()).ToUnixTimeMilliseconds();
    public static DateTime DesdeMilis(long milis) => DateTimeOffset.FromUnixTimeMilliseconds(milis).LocalDateTime;
}

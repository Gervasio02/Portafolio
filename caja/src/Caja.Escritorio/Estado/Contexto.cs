using System.IO;
using System.Windows.Threading;
using Caja.Datos;
using Caja.Dominio;
using CommunityToolkit.Mvvm.ComponentModel;

namespace Caja.Escritorio.Estado;

/// <summary>Lo que comparten todas las pantallas: los datos abiertos, quién está usando la app y en qué caja.</summary>
public sealed partial class Contexto(Nucleo nucleo) : ObservableObject, IDisposable
{
    public Nucleo N { get; } = nucleo;
    public Negocio Negocio { get; private set; } = nucleo.Ajustes.Negocio() ?? new("Mi negocio", null, null, Rubro.Otro, 0);
    public bool EsPractica { get; } = nucleo.EsPractica;

    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(EsDueno), nameof(Quien))]
    public partial Usuario? Usuario { get; set; }

    [ObservableProperty] public partial CajaRegistradora Caja { get; set; } = Ultima(nucleo);

    [ObservableProperty]
    [NotifyPropertyChangedFor(nameof(CajaAbierta))]
    public partial Turno? Turno { get; set; }

    public bool EsDueno => Usuario?.Rol == Rol.Dueno;
    public bool CajaAbierta => Turno is not null;
    public Operador Quien => new(Usuario?.Id ?? 0);

    partial void OnCajaChanged(CajaRegistradora value)
    {
        LeerTurno();
        try { N.Ajustes.Poner(Quien, ServicioAjustes.CajaElegida, value.Id.ToString()); }
        catch (Microsoft.Data.Sqlite.SqliteException ex) { Registro.Anotar(ex, "caja elegida"); } // solo se pierde el recuerdo
    }

    /// <summary>
    /// La caja que se estaba usando. Si no se anotó o ya no hay varias, la que tiene un turno abierto: partir siempre en la primera
    /// hacía ver cerrada una caja que seguía abierta.
    /// </summary>
    private static CajaRegistradora Ultima(Nucleo n)
    {
        var cajas = n.Turnos.Cajas();
        var varias = n.Ajustes.Negocio()?.Tiene(Capacidades.VariasCajas) == true;
        return cajas.FirstOrDefault(c => varias && c.Id == n.Ajustes.Numero(ServicioAjustes.CajaElegida))
            ?? cajas.FirstOrDefault(c => c.Id == n.Turnos.Abiertos().FirstOrDefault()?.CajaId) ?? cajas[0];
    }

    public void LeerTurno() => Turno = N.Turnos.Abierto(Caja.Id);

    public void LeerNegocio()
    {
        Negocio = N.Ajustes.Negocio() ?? Negocio;
        OnPropertyChanged(nameof(Negocio));
    }

    public bool Tiene(Capacidades c) => Negocio.Tiene(c);

    public void Dispose() => N.Dispose();
}

/// <summary>
/// Registro de errores en la carpeta de datos. Guarda el tipo de error y el lugar del código, nunca los
/// mensajes de las reglas ni datos de ventas o clientes.
/// </summary>
public static class Registro
{
    private static string? _carpeta;
    private static readonly Lock Uno = new();

    public static void Iniciar(CarpetaDatos carpeta)
    {
        _carpeta = carpeta.Registros;
        try
        {
            Directory.CreateDirectory(_carpeta);
            foreach (var viejo in Directory.GetFiles(_carpeta, "errores-*.txt").OrderDescending().Skip(6)) File.Delete(viejo);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { _carpeta = null; }
    }

    public static void Anotar(Exception ex, string donde)
    {
        if (_carpeta is null) return;
        try
        {
            lock (Uno)
                File.AppendAllText(Path.Combine(_carpeta, $"errores-{DateTime.Now:yyyy-MM}.txt"),
                    $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} v{Version} {donde}\r\n{Describir(ex)}\r\n");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    internal static string Describir(Exception ex)
    {
        var codigo = ex is Microsoft.Data.Sqlite.SqliteException s ? $" (SQLite {s.SqliteErrorCode}/{s.SqliteExtendedErrorCode})" : ex is IOException ? $" (0x{ex.HResult:X8})" : "";
        // La traza trae rutas del computador donde se compiló: se deja solo el nombre del archivo.
        var traza = string.Join("\r\n", (ex.StackTrace ?? "").Split('\n').Take(14).Select(l =>
        {
            var en = l.IndexOf(" in ", StringComparison.Ordinal);
            return (en < 0 ? l : l[..en] + " en " + Path.GetFileName(l[(en + 4)..])).TrimEnd();
        }));
        return $"{ex.GetType().FullName}{codigo}\r\n{traza}" + (ex.InnerException is { } causa ? $"\r\ncausa: {Describir(causa)}" : "");
    }

    public static string Version { get; } = typeof(Registro).Assembly.GetName().Version?.ToString(3) ?? "";
}

/// <summary>Ejecuta algo una vez que se deja de escribir por un momento.</summary>
public sealed class Demora
{
    private readonly DispatcherTimer _reloj;
    private Action? _accion;

    public Demora(int milisegundos)
    {
        _reloj = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(milisegundos) };
        _reloj.Tick += (_, _) => Ahora();
    }

    public void Pedir(Action accion) { _accion = accion; _reloj.Stop(); _reloj.Start(); }
    public void Ahora() { _reloj.Stop(); var a = _accion; _accion = null; a?.Invoke(); }
    public void Cancelar() { _reloj.Stop(); _accion = null; }
}

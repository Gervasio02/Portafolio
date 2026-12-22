using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Threading;
using Caja.Datos;
using Caja.Dominio;
using Caja.Escritorio.Estado;

namespace Caja.Escritorio;

public partial class App : Application
{
    private CandadoInstancia? _candado;

    /// <summary>
    /// Opciones: --datos &lt;carpeta&gt; usa otra carpeta de datos; --demo &lt;rubro&gt; abre un negocio
    /// ficticio, siempre el mismo aunque haya varias copias del programa.
    /// </summary>
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        var chile = (CultureInfo)CultureInfo.GetCultureInfo("es-CL").Clone();
        CultureInfo.DefaultThreadCurrentCulture = CultureInfo.DefaultThreadCurrentUICulture = CultureInfo.CurrentCulture = CultureInfo.CurrentUICulture = chile;
        FrameworkElement.LanguageProperty.OverrideMetadata(typeof(FrameworkElement), new FrameworkPropertyMetadata(XmlLanguage.GetLanguage("es-CL")));

        try
        {
            Rubro? demo = Enum.TryParse<Rubro>(Opcion(e.Args, "--demo"), true, out var r) && Enum.IsDefined(r) ? r : null;
            if (demo is null && e.Args.Contains("--demo"))
            {
                // Seguir abriría el negocio real, y las ventas de muestra quedarían ahí.
                MessageBox.Show($"No conozco esa demostración. Después de --demo escribe una de estas: {string.Join(", ", Enum.GetNames<Rubro>())}.", "Caja", MessageBoxButton.OK, MessageBoxImage.Information);
                Shutdown(1);
                return;
            }
            var datos = Opcion(e.Args, "--datos");
            var carpeta = new CarpetaDatos(demo is { } rubro && datos is null ? CarpetaDatos.DeDemostracion(rubro) : CarpetaDatos.Elegir(datos));
            Directory.CreateDirectory(carpeta.Raiz);
            _candado = CandadoInstancia.Tomar(carpeta);
            if (_candado is null) { MostrarLaAbierta(carpeta); Shutdown(); return; }
            Registro.Iniciar(carpeta);
            DispatcherUnhandledException += AlFallar;
            TaskScheduler.UnobservedTaskException += (_, a) => { Registro.Anotar(a.Exception, "tarea"); a.SetObserved(); };
            AppDomain.CurrentDomain.UnhandledException += (_, a) => { if (a.ExceptionObject is Exception ex) Registro.Anotar(ex, "fatal"); };

            var principal = new Principal(carpeta, demo);
            MainWindow = new Ventana(principal);
            if (Opcion(e.Args, "--ventana")?.Split('x') is [var ancho, var alto] && double.TryParse(ancho, out var w) && double.TryParse(alto, out var h))
            {
                (MainWindow.WindowState, MainWindow.Width, MainWindow.Height) = (WindowState.Normal, w, h);
                ((Ventana)MainWindow).SinLimiteDeTamano();
            }
            principal.Iniciar();
            MainWindow.Show();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            MessageBox.Show("No se pudo abrir la carpeta con los datos. Revisa que el disco no esté lleno ni protegido y vuelve a intentarlo.", "Caja", MessageBoxButton.OK, MessageBoxImage.Warning);
            Shutdown(1);
        }
    }

    protected override void OnExit(ExitEventArgs e)
    {
        (MainWindow?.DataContext as Principal)?.Ctx?.Dispose();
        _candado?.Dispose();
        base.OnExit(e);
    }

    private static string? Opcion(string[] args, string nombre)
    {
        var i = Array.IndexOf(args, nombre);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }

    /// <summary>Un error inesperado se anota y se explica; la app sigue abierta con lo último guardado.</summary>
    private async void AlFallar(object sender, DispatcherUnhandledExceptionEventArgs e)
    {
        e.Handled = true;
        if (MainWindow?.DataContext is Principal { HayCuadro: false } p) await p.MostrarError(e.Exception);
        else Registro.Anotar(e.Exception, "pantalla");
    }

    /// <summary>Si ya hay una abierta, la trae al frente en vez de abrir otra.</summary>
    private static void MostrarLaAbierta(CarpetaDatos carpeta)
    {
        if (!Ventanas.Traer(carpeta)) MessageBox.Show("Caja ya está abierta en este computador.", "Caja", MessageBoxButton.OK, MessageBoxImage.Information);
    }
}

/// <summary>Reconoce las ventanas de la app por la carpeta de datos que usan: el título puede repetirse.</summary>
internal static class Ventanas
{
    private const string Marca = "Caja.Datos";

    public static void Marcar(Window ventana, CarpetaDatos carpeta) => SetProp(new WindowInteropHelper(ventana).Handle, Marca, Huella(carpeta));

    public static bool Traer(CarpetaDatos carpeta)
    {
        if (Buscar(h => h == Huella(carpeta)) is not { } ventana) return false;
        if (IsIconic(ventana)) ShowWindow(ventana, 9);
        SetForegroundWindow(ventana);
        return true;
    }

    /// <summary>Título de otra ventana de la app que trabaja con otros datos, si hay.</summary>
    public static string? Otra(CarpetaDatos carpeta)
    {
        if (Buscar(h => h != IntPtr.Zero && h != Huella(carpeta)) is not { } ventana) return null;
        var texto = new char[200];
        return new string(texto, 0, GetWindowText(ventana, texto, texto.Length));
    }

    private static IntPtr Huella(CarpetaDatos carpeta) =>
        new(BitConverter.ToInt32(SHA256.HashData(Encoding.UTF8.GetBytes(carpeta.Raiz.TrimEnd('\\').ToUpperInvariant()))) | 1);

    private static IntPtr? Buscar(Func<IntPtr, bool> sirve)
    {
        IntPtr? hallada = null;
        EnumWindows((v, _) => { if (!sirve(GetProp(v, Marca))) return true; hallada = v; return false; }, IntPtr.Zero);
        return hallada;
    }

    private delegate bool CadaVentana(IntPtr ventana, IntPtr dato);
    [DllImport("user32.dll")] private static extern bool EnumWindows(CadaVentana cada, IntPtr dato);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool SetProp(IntPtr ventana, string nombre, IntPtr valor);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr GetProp(IntPtr ventana, string nombre);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr ventana, [Out] char[] texto, int largo);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr ventana);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr ventana);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr ventana, int modo);
}

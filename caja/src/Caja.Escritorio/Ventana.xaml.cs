using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using Caja.Escritorio.Controles;
using Caja.Escritorio.Estado;
using Caja.Escritorio.Pantallas;

namespace Caja.Escritorio;

public partial class Ventana : Window
{
    private const double AnchoDiseno = 960, AltoDiseno = 540, AltoFranja = 62;
    private readonly Principal _p;
    private readonly DispatcherTimer _guia = new() { Interval = TimeSpan.FromMilliseconds(120) };
    private IInputElement? _focoAnterior;

    public Ventana(Principal principal)
    {
        _p = principal;
        InitializeComponent();
        DataContext = principal;
        SizeChanged += (_, _) => Ajustar();
        // Primero el teclado numérico: si no, su coma se tomaría como la tecla Suprimir.
        PreviewKeyDown += (_, e) => { _p.Actividad(); e.Handled = TecladoNumerico.Escribir(e) || _p.Tecla(e); };
        PreviewTextInput += (_, e) => e.Handled = _p.Escribir(e.Text);
        SourceInitialized += (_, _) => Ventanas.Marcar(this, _p.Carpeta);
        Activated += (_, _) => _p.RevisarOtras();
        PreviewMouseDown += (_, _) => _p.Actividad();
        PreviewTouchDown += (_, _) => _p.Actividad();
        principal.PropertyChanged += (_, e) =>
        {
            if (e.PropertyName == nameof(Principal.Letra)) Ajustar();
            if (e.PropertyName == nameof(Principal.Cuadro)) AlCambiarCuadro();
            if (e.PropertyName == nameof(Principal.Ocupado)) Cursor = _p.Ocupado ? Cursors.AppStarting : null;
            if (e.PropertyName == nameof(Principal.Guia)) { if (_p.Guia is null) { _guia.Stop(); MarcoGuia.Visibility = Visibility.Collapsed; } else _guia.Start(); LugarGuia(); }
        };
        _guia.Tick += (_, _) => UbicarGuia();
        Closing += AlCerrar;
    }

    /// <summary>Solo para revisar el diseño (--ventana): deja abrir la ventana más grande que la pantalla.</summary>
    public void SinLimiteDeTamano() => SourceInitialized += (_, _) =>
        System.Windows.Interop.HwndSource.FromHwnd(new System.Windows.Interop.WindowInteropHelper(this).Handle)!.AddHook((IntPtr _, int mensaje, IntPtr _, IntPtr dato, ref bool _) =>
        {
            if (mensaje != 0x0024) return IntPtr.Zero; // WM_GETMINMAXINFO: los últimos 8 bytes son el tamaño máximo.
            System.Runtime.InteropServices.Marshal.WriteInt32(dato, 32, 8000);
            System.Runtime.InteropServices.Marshal.WriteInt32(dato, 36, 8000);
            return IntPtr.Zero;
        });

    /// <summary>
    /// Todo se dibuja para 960×540 como mínimo. Si la pantalla da menos (1366×768 al 150 %), se achica un poco
    /// en vez de cortar botones; la letra grande llega solo hasta donde quepa.
    /// </summary>
    private void Ajustar()
    {
        if (Content is not FrameworkElement || ActualWidth == 0) return;
        var borde = WindowState == WindowState.Maximized ? 0 : 16;
        var ancho = ActualWidth - borde;
        var alto = ActualHeight - SystemParameters.WindowCaptionHeight - borde - 8;
        var cabe = Math.Min(ancho / AnchoDiseno, alto / (AltoDiseno + (_p.Guia is null ? 0 : AltoFranja)));
        // En una pantalla grande sobra espacio: parte de él se usa en letra y botones más grandes.
        var amplia = Math.Clamp(1 + (Math.Min(ancho / 1366, alto / 700) - 1) * 0.6, 1, 1.3);
        var escala = Math.Clamp(Math.Min(_p.Letra * amplia, cabe), 0.7, 1.8);
        Escala.ScaleX = Escala.ScaleY = escala;
    }

    private void AlCambiarCuadro()
    {
        Contenido.IsEnabled = !_p.HayCuadro;
        LugarGuia();
        if (_p.HayCuadro) { _focoAnterior ??= FocusManager.GetFocusedElement(this); return; }
        var foco = _focoAnterior;
        _focoAnterior = null;
        if (foco is FrameworkElement el) Dispatcher.BeginInvoke(DispatcherPriority.Input, () => { if (el.IsVisible && !_p.HayCuadro) el.Focus(); });
    }

    private void LugarGuia()
    {
        var (guia, cuadro) = (_p.Guia is not null, _p.HayCuadro);
        TarjetaGuia.Visibility = guia && !cuadro ? Visibility.Visible : Visibility.Collapsed;
        FranjaGuia.Visibility = guia && cuadro ? Visibility.Visible : Visibility.Collapsed;
        MarcoCuadros.Margin = new Thickness(12, guia ? AltoFranja + 8 : 12, 12, 12);
        Ajustar();
    }

    private void UbicarGuia()
    {
        var el = _p.Guia?.Control is { } nombre ? Ayudas.BuscarGuia(nombre) : null;
        if (el is null || !el.IsDescendantOf(Raiz)) { MarcoGuia.Visibility = Visibility.Collapsed; return; }
        var zona = el.TransformToAncestor(Raiz).TransformBounds(new Rect(el.RenderSize));
        Canvas.SetLeft(MarcoGuia, zona.X - 8);
        Canvas.SetTop(MarcoGuia, zona.Y - 8);
        MarcoGuia.Width = zona.Width + 16;
        MarcoGuia.Height = zona.Height + 16;
        MarcoGuia.Visibility = Visibility.Visible;

        // La tarjeta se va a la esquina que no tape el control ni el cuadro abierto.
        var tarjeta = new Size(TarjetaGuia.ActualWidth + 20, TarjetaGuia.ActualHeight + 20);
        var (w, h) = (Raiz.ActualWidth, Raiz.ActualHeight);
        foreach (var (izquierda, arriba) in new[] { (true, false), (true, true), (false, true), (false, false) })
        {
            var lugar = new Rect(izquierda ? 100 : w - tarjeta.Width, arriba ? 60 : h - tarjeta.Height, tarjeta.Width, tarjeta.Height);
            if (lugar.IntersectsWith(zona)) continue;
            TarjetaGuia.HorizontalAlignment = izquierda ? HorizontalAlignment.Left : HorizontalAlignment.Right;
            TarjetaGuia.VerticalAlignment = arriba ? VerticalAlignment.Top : VerticalAlignment.Bottom;
            TarjetaGuia.Margin = new Thickness(izquierda ? 108 : 0, arriba ? 64 : 0, izquierda ? 0 : 16, arriba ? 0 : 16);
            return;
        }
    }

    private bool _cerrando;

    private async void AlCerrar(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (_cerrando || _p.Cambiando || _p.Ctx is not { } c) return;
        var abierta = !c.EsPractica && c.CajaAbierta;
        if (!abierta && !_p.Ocupado) return;
        e.Cancel = true;
        if (_p.Ocupado || _p.HayCuadro) return;
        if (!await _p.Preguntar("La caja sigue abierta", "Puedes salir igual y seguir después con el mismo turno. Si terminó el día, conviene cerrarla y contar el efectivo.", "Salir igual", "Quedarme")) return;
        _cerrando = true;
        Close();
    }
}

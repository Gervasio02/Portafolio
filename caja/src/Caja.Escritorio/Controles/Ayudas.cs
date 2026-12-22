using System.Globalization;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Caja.Dominio;

namespace Caja.Escritorio.Controles;

/// <summary>Propiedades adjuntas: texto de pista, foco al aparecer y nombre para el tutorial.</summary>
public static class Ayudas
{
    public static readonly DependencyProperty PistaProperty = DependencyProperty.RegisterAttached("Pista", typeof(string), typeof(Ayudas), new PropertyMetadata(""));
    public static string GetPista(DependencyObject o) => (string)o.GetValue(PistaProperty);
    public static void SetPista(DependencyObject o, string v) => o.SetValue(PistaProperty, v);

    /// <summary>Pone el cursor aquí cuando la pantalla o el cuadro aparece.</summary>
    public static readonly DependencyProperty FocoAlAbrirProperty = DependencyProperty.RegisterAttached("FocoAlAbrir", typeof(bool), typeof(Ayudas), new PropertyMetadata(false, (o, e) =>
    {
        if (o is not FrameworkElement el || e.NewValue is not true) return;
        el.IsVisibleChanged += (_, _) => { if (el.IsVisible) Enfocar(el); };
        el.Loaded += (_, _) => Enfocar(el);
    }));
    public static bool GetFocoAlAbrir(DependencyObject o) => (bool)o.GetValue(FocoAlAbrirProperty);
    public static void SetFocoAlAbrir(DependencyObject o, bool v) => o.SetValue(FocoAlAbrirProperty, v);

    public static void Enfocar(FrameworkElement el) => el.Dispatcher.BeginInvoke(DispatcherPriority.Input, () =>
    {
        if (!el.Focus()) el.MoveFocus(new TraversalRequest(FocusNavigationDirection.First));
        if (el is TextBox t) t.SelectAll();
    });

    private static readonly Dictionary<string, WeakReference<FrameworkElement>> Guias = [];

    /// <summary>Nombre con que el tutorial encuentra el control para resaltarlo.</summary>
    public static readonly DependencyProperty GuiaProperty = DependencyProperty.RegisterAttached("Guia", typeof(string), typeof(Ayudas), new PropertyMetadata("", (o, e) =>
    {
        if (o is not FrameworkElement el || e.NewValue is not string { Length: > 0 } nombre) return;
        Guias[nombre] = new(el);
        el.Loaded += (_, _) => Guias[nombre] = new(el);
    }));
    public static string GetGuia(DependencyObject o) => (string)o.GetValue(GuiaProperty);
    public static void SetGuia(DependencyObject o, string v) => o.SetValue(GuiaProperty, v);
    public static FrameworkElement? BuscarGuia(string nombre) => Guias.TryGetValue(nombre, out var w) && w.TryGetTarget(out var el) && el.IsVisible ? el : null;
}

/// <summary>Ícono de trazo que toma el color del texto donde está puesto.</summary>
public sealed class Icono : FrameworkElement
{
    public static readonly DependencyProperty DatosProperty = DependencyProperty.Register(nameof(Datos), typeof(Geometry), typeof(Icono), new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty TamanoProperty = DependencyProperty.Register(nameof(Tamano), typeof(double), typeof(Icono), new FrameworkPropertyMetadata(24.0, FrameworkPropertyMetadataOptions.AffectsMeasure | FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty LlenoProperty = DependencyProperty.Register(nameof(Lleno), typeof(bool), typeof(Icono), new FrameworkPropertyMetadata(false, FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty ColorProperty = TextBlock.ForegroundProperty.AddOwner(typeof(Icono), new FrameworkPropertyMetadata(Brushes.Black, FrameworkPropertyMetadataOptions.AffectsRender | FrameworkPropertyMetadataOptions.Inherits));

    public Geometry? Datos { get => (Geometry?)GetValue(DatosProperty); set => SetValue(DatosProperty, value); }
    public double Tamano { get => (double)GetValue(TamanoProperty); set => SetValue(TamanoProperty, value); }
    public bool Lleno { get => (bool)GetValue(LlenoProperty); set => SetValue(LlenoProperty, value); }
    public Brush Color { get => (Brush)GetValue(ColorProperty); set => SetValue(ColorProperty, value); }

    public Icono() => IsHitTestVisible = false;
    static Icono() => VerticalAlignmentProperty.OverrideMetadata(typeof(Icono), new FrameworkPropertyMetadata(VerticalAlignment.Center));
    protected override Size MeasureOverride(Size disponible) => new(Tamano, Tamano);

    protected override void OnRender(DrawingContext dc)
    {
        if (Datos is null) return;
        var lapiz = new Pen(Color, 2) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round, LineJoin = PenLineJoin.Round };
        dc.PushTransform(new ScaleTransform(Tamano / 24, Tamano / 24));
        dc.DrawGeometry(Lleno ? Color : null, lapiz, Datos);
        dc.Pop();
    }
}

public sealed class PesosConverter : IValueConverter
{
    public object Convert(object? valor, Type t, object? p, CultureInfo c) => valor is long pesos ? Dinero.Formato(pesos) : "";
    public object ConvertBack(object? valor, Type t, object? p, CultureInfo c) => throw new NotSupportedException();
}

/// <summary>Visible si el valor es verdadero, un texto con contenido, un número mayor que cero o un objeto. Con «no», al revés.</summary>
public sealed class VisibleConverter : IValueConverter
{
    public object Convert(object? valor, Type t, object? p, CultureInfo c)
    {
        var si = valor switch { null => false, bool b => b, string s => s.Length > 0, int n => n > 0, long n => n > 0, _ => true };
        return si != (p is "no") ? Visibility.Visible : Visibility.Collapsed;
    }
    public object ConvertBack(object? valor, Type t, object? p, CultureInfo c) => throw new NotSupportedException();
}

/// <summary>Para grupos de opciones: marcada cuando el valor es igual al parámetro.</summary>
public sealed class IgualConverter : IValueConverter
{
    public object Convert(object? valor, Type t, object? p, CultureInfo c) => Equals(valor?.ToString(), p?.ToString());
    public object ConvertBack(object? valor, Type t, object? p, CultureInfo c) =>
        valor is true && p is not null ? (t.IsEnum ? Enum.Parse(t, p.ToString()!) : System.Convert.ChangeType(p, t, CultureInfo.InvariantCulture)) : Binding.DoNothing;
}

public sealed class PincelConverter : IValueConverter
{
    private static readonly BrushConverter Pinceles = new();
    public object? Convert(object? valor, Type t, object? p, CultureInfo c) => Pinceles.ConvertFromString(valor as string ?? "#5B6B7C");
    public object ConvertBack(object? valor, Type t, object? p, CultureInfo c) => throw new NotSupportedException();
}

public static class Fotos
{
    public static BitmapImage? Abrir(byte[]? jpeg)
    {
        if (jpeg is null) return null;
        try
        {
            var imagen = new BitmapImage();
            imagen.BeginInit();
            imagen.CacheOption = BitmapCacheOption.OnLoad;
            imagen.StreamSource = new MemoryStream(jpeg);
            imagen.EndInit();
            imagen.Freeze();
            return imagen;
        }
        catch (Exception ex) when (ex is NotSupportedException or IOException or ArgumentException) { return null; }
    }

    /// <summary>Achica la foto a 360 px y la vuelve a grabar: ocupa poco y pierde los datos ocultos (lugar, cámara).</summary>
    public static byte[] Reducir(string ruta)
    {
        try
        {
            using var archivo = File.OpenRead(ruta);
            var cuadro = BitmapDecoder.Create(archivo, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad).Frames[0];
            var escala = Math.Min(1, 360.0 / Math.Max(cuadro.PixelWidth, cuadro.PixelHeight));
            var salida = new JpegBitmapEncoder { QualityLevel = 82 };
            salida.Frames.Add(BitmapFrame.Create(new FormatConvertedBitmap(new TransformedBitmap(cuadro, new ScaleTransform(escala, escala)), PixelFormats.Bgr24, null, 0)));
            using var memoria = new MemoryStream();
            salida.Save(memoria);
            return memoria.ToArray();
        }
        catch (Exception ex) when (ex is NotSupportedException or FileFormatException or ArgumentException or OverflowException)
        {
            throw new ReglaException("No se pudo abrir esa imagen. Usa una foto JPG o PNG.");
        }
    }
}

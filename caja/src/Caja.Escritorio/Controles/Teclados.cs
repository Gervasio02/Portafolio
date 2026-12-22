using System.Globalization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Media;
using Caja.Dominio;
using Caja.Escritorio.Impresion;

namespace Caja.Escritorio.Controles;

/// <summary>PIN escrito con los puntos a la vista, sin mostrar los números.</summary>
public sealed class CampoPin : ContentControl
{
    private readonly PasswordBox _caja = new() { MaxLength = Dominio.Pin.Maximo };

    public static readonly DependencyProperty PinProperty = DependencyProperty.Register(nameof(Pin), typeof(string), typeof(CampoPin),
        new FrameworkPropertyMetadata("", FrameworkPropertyMetadataOptions.BindsTwoWayByDefault, (o, e) => { var c = ((CampoPin)o)._caja; if (c.Password != (string?)e.NewValue) c.Password = (string?)e.NewValue ?? ""; }));
    public string Pin { get => (string)GetValue(PinProperty); set => SetValue(PinProperty, value); }
    public string Nombre { set => AutomationProperties.SetName(_caja, value); }

    public CampoPin()
    {
        Focusable = false;
        Content = _caja;
        _caja.PreviewTextInput += (_, e) => e.Handled = !e.Text.All(char.IsAsciiDigit);
        _caja.PasswordChanged += (_, _) => SetCurrentValue(PinProperty, _caja.Password);
    }
}

/// <summary>Teclas de número grandes, como las de una calculadora. No quitan el foco del campo.</summary>
public static class Teclas
{
    public static UniformGrid Crear(string izquierda, Action<string> escribir, Action borrar, double alto, UIElement dueno)
    {
        var grilla = new UniformGrid { Columns = 3 };
        foreach (var t in new[] { "7", "8", "9", "4", "5", "6", "1", "2", "3", izquierda, "0", "borrar" })
        {
            if (t.Length == 0) { grilla.Children.Add(new Border()); continue; }
            var boton = new Button { Margin = new Thickness(3), MinHeight = alto, Focusable = false, FontSize = 24, Padding = new Thickness(0) };
            boton.SetResourceReference(Control.FontFamilyProperty, "Rotulo");
            if (t == "borrar")
            {
                var icono = new Icono { Tamano = 26 };
                icono.SetResourceReference(Icono.DatosProperty, "IcoRetroceso");
                boton.Content = icono;
                AutomationProperties.SetName(boton, "Borrar un número");
                boton.Click += (_, _) => borrar();
            }
            else
            {
                boton.Content = t;
                AutomationProperties.SetName(boton, t == "," ? "coma" : t);
                boton.Click += (_, _) => escribir(t);
            }
            grilla.Children.Add(boton);
        }
        return grilla;
    }
}

/// <summary>Ingreso con PIN: teclas en pantalla. Los números del teclado llegan por <see cref="IPidePin"/>.</summary>
public sealed class TecladoPin : ContentControl
{
    private readonly StackPanel _puntos = new() { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center };

    public static readonly DependencyProperty PinProperty = DependencyProperty.Register(nameof(Pin), typeof(string), typeof(TecladoPin),
        new FrameworkPropertyMetadata("", FrameworkPropertyMetadataOptions.BindsTwoWayByDefault, (o, _) => ((TecladoPin)o).Pintar()));
    public string Pin { get => (string)GetValue(PinProperty) ?? ""; set => SetValue(PinProperty, value); }

    public TecladoPin()
    {
        Focusable = true;
        HorizontalContentAlignment = HorizontalAlignment.Stretch;
        SetResourceReference(FocusVisualStyleProperty, "Foco");
        AutomationProperties.SetName(this, "PIN");
        var visor = new Border { Child = _puntos, MinHeight = 54, Margin = new Thickness(3, 0, 3, 5) };
        visor.SetResourceReference(StyleProperty, "Visor");
        var pila = new StackPanel();
        pila.Children.Add(visor);
        pila.Children.Add(Teclas.Crear("", Escribir, Borrar, 54, this));
        Content = pila;
        Pintar();
    }

    protected override AutomationPeer OnCreateAutomationPeer() => new FrameworkElementAutomationPeer(this);
    private void Escribir(string t) { if (Pin.Length < Dominio.Pin.Maximo) SetCurrentValue(PinProperty, Pin + t); Focus(); }
    private void Borrar() { if (Pin.Length > 0) SetCurrentValue(PinProperty, Pin[..^1]); Focus(); }

    private void Pintar()
    {
        // Al escribir, el foco vuelve aquí: Enter entra, en vez de apretar el último botón que se tocó.
        if (Pin.Length > 0 && IsVisible && !IsKeyboardFocused) Focus();
        _puntos.Children.Clear();
        for (var i = 0; i < Math.Max(Dominio.Pin.Minimo, Pin.Length); i++)
            _puntos.Children.Add(new System.Windows.Shapes.Ellipse
            {
                Width = 16, Height = 16, Margin = new Thickness(7, 0, 7, 0), StrokeThickness = 2, Stroke = Brushes.White,
                Fill = i < Pin.Length ? Brushes.White : Brushes.Transparent,
            });
    }
}

/// <summary>Teclado numérico que escribe en un texto enlazado (montos, pesos, cantidades).</summary>
public sealed class TecladoNumeros : ContentControl
{
    public static readonly DependencyProperty TextoProperty = DependencyProperty.Register(nameof(Texto), typeof(string), typeof(TecladoNumeros),
        new FrameworkPropertyMetadata("", FrameworkPropertyMetadataOptions.BindsTwoWayByDefault));
    public string Texto { get => (string)GetValue(TextoProperty) ?? ""; set => SetValue(TextoProperty, value); }

    public static readonly DependencyProperty ConComaProperty = DependencyProperty.Register(nameof(ConComa), typeof(bool), typeof(TecladoNumeros), new PropertyMetadata(false, (o, _) => ((TecladoNumeros)o).Armar()));
    public bool ConComa { get => (bool)GetValue(ConComaProperty); set => SetValue(ConComaProperty, value); }
    public double Alto { get; set; } = 52;
    /// <summary>Escribe en el campo que tiene el cursor, para pantallas con varios montos.</summary>
    public bool AlCampo { get; set; }

    /// <summary>Lo primero que se toca reemplaza el valor que venía puesto, como en una calculadora.</summary>
    private string? _puesto;

    public TecladoNumeros()
    {
        Focusable = false;
        HorizontalContentAlignment = HorizontalAlignment.Stretch;
        Loaded += (_, _) => { _puesto = Texto; Armar(); };
    }

    private void Armar()
    {
        if (!IsLoaded) return;
        Content = Teclas.Crear(ConComa ? "," : "000", t =>
        {
            if (AlCampo)
            {
                if (Keyboard.FocusedElement is TextBox campo) { if (campo.Text.Length < 13) campo.SetCurrentValue(TextBox.TextProperty, campo.Text + t); AlFinal(); }
                return;
            }
            var antes = Texto == _puesto ? "" : Texto;
            _puesto = null;
            if (t == "," && (antes.Contains(',') || antes.Length == 0)) t = antes.Length == 0 ? "0," : "";
            if (antes.Length < 13) SetCurrentValue(TextoProperty, antes + t);
            AlFinal();
        }, () =>
        {
            _puesto = null;
            if (AlCampo) { if (Keyboard.FocusedElement is TextBox { Text.Length: > 0 } campo) campo.SetCurrentValue(TextBox.TextProperty, campo.Text[..^1]); }
            else if (Texto.Length > 0) SetCurrentValue(TextoProperty, Texto[..^1]);
            AlFinal();
        }, Alto, this);
    }

    /// <summary>Deja el cursor al final, para poder seguir con el teclado del computador.</summary>
    private static void AlFinal() { if (Keyboard.FocusedElement is TextBox campo) campo.CaretIndex = campo.Text.Length; }
}

/// <summary>Pone los puntos de miles mientras se escribe un monto.</summary>
public static class Montos
{
    public static readonly DependencyProperty ConPuntosProperty = DependencyProperty.RegisterAttached("ConPuntos", typeof(bool), typeof(Montos), new PropertyMetadata(false, (o, e) =>
    {
        if (o is TextBox caja && e.NewValue is true) { caja.TextChanged += (_, _) => Ordenar(caja); Ordenar(caja); }
    }));
    public static bool GetConPuntos(DependencyObject o) => (bool)o.GetValue(ConPuntosProperty);
    public static void SetConPuntos(DependencyObject o, bool v) => o.SetValue(ConPuntosProperty, v);

    private static void Ordenar(TextBox caja)
    {
        var limpio = caja.Text.Replace(".", "").Replace("$", "").Trim();
        // Si hay algo que no es número se deja a la vista: el mensaje de error explica qué corregir.
        if (limpio.Length is 0 or > 12 || !limpio.All(char.IsAsciiDigit)) return;
        var ordenado = long.Parse(limpio, CultureInfo.InvariantCulture).ToString("#,0", CultureInfo.InvariantCulture).Replace(',', '.');
        if (ordenado == caja.Text) return;
        var alFinal = caja.Text.Length - caja.CaretIndex;
        caja.Text = ordenado;
        caja.CaretIndex = Math.Max(0, ordenado.Length - alFinal);
    }
}

/// <summary>La boleta tal como sale impresa, sobre papel con el corte dentado.</summary>
public sealed class HojaPapel : FrameworkElement
{
    public static readonly DependencyProperty DocumentoProperty = DependencyProperty.Register(nameof(Documento), typeof(Documento), typeof(HojaPapel),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsMeasure | FrameworkPropertyMetadataOptions.AffectsRender, (o, e) =>
        {
            var hoja = (HojaPapel)o;
            hoja._dibujo = e.NewValue is Documento d ? Impresora.Dibujar(d) : null;
            AutomationProperties.SetName(hoja, e.NewValue is Documento doc ? doc.Titulo + ". " + string.Join(". ", doc.Lineas.Select(l => l.Texto.Trim()).Where(t => t.Any(char.IsLetterOrDigit))) : "");
        }));
    public Documento? Documento { get => (Documento?)GetValue(DocumentoProperty); set => SetValue(DocumentoProperty, value); }
    public double Aumento { get; set; } = 1.15;
    private (DrawingVisual Visual, double Ancho, double Alto)? _dibujo;

    protected override AutomationPeer OnCreateAutomationPeer() => new FrameworkElementAutomationPeer(this);
    protected override Size MeasureOverride(Size disponible) => _dibujo is { } d ? new Size(d.Ancho * Aumento, d.Alto * Aumento) : new Size();

    protected override void OnRender(DrawingContext dc)
    {
        if (_dibujo is not { } d) return;
        dc.PushTransform(new ScaleTransform(Aumento, Aumento));
        const double diente = 5;
        var borde = new StreamGeometry();
        using (var g = borde.Open())
        {
            g.BeginFigure(new Point(0, 0), true, true);
            g.LineTo(new Point(d.Ancho, 0), true, false);
            g.LineTo(new Point(d.Ancho, d.Alto - diente), true, false);
            var n = (int)Math.Round(d.Ancho / (diente * 2));
            for (var i = n * 2 - 1; i >= 0; i--) g.LineTo(new Point(d.Ancho * i / (n * 2), i % 2 == 0 ? d.Alto - diente : d.Alto), true, false);
        }
        dc.DrawGeometry(Brushes.White, new Pen((Brush)FindResource("Borde"), 1), borde);
        dc.DrawDrawing(d.Visual.Drawing);
        dc.Pop();
    }
}

/// <summary>Visible cuando el valor es igual al parámetro (acepta varios separados por «|»).</summary>
public sealed class VisibleSiConverter : IValueConverter
{
    public object Convert(object? valor, Type t, object? p, CultureInfo c) => (p?.ToString() ?? "").Split('|').Contains(valor?.ToString() ?? "") ? Visibility.Visible : Visibility.Collapsed;
    public object ConvertBack(object? valor, Type t, object? p, CultureInfo c) => throw new NotSupportedException();
}

public sealed class RecursoConverter : IValueConverter
{
    public object? Convert(object? valor, Type t, object? p, CultureInfo c) => valor is string clave ? Application.Current.TryFindResource(clave) : null;
    public object ConvertBack(object? valor, Type t, object? p, CultureInfo c) => throw new NotSupportedException();
}

/// <summary>Nombre que se muestra para los valores fijos (unidades, medios, rubros).</summary>
public sealed class NombreConverter : IValueConverter
{
    public object Convert(object? valor, Type t, object? p, CultureInfo c) => valor switch
    {
        Unidad u => Cantidades.Nombre(u),
        MedioPago m => Medios.Nombre(m),
        Rubro r => Rubros.Nombre(r),
        Rol.Dueno => "Dueño",
        Rol.Cajero => "Cajero",
        AnchoPapel.Mm58 => "58 mm (angosto)",
        AnchoPapel.Mm80 => "80 mm (ancho)",
        _ => valor?.ToString() ?? "",
    };
    public object ConvertBack(object? valor, Type t, object? p, CultureInfo c) => throw new NotSupportedException();
}

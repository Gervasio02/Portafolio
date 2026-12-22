using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Threading;

namespace Caja.Escritorio.Controles;

/// <summary>Une un grupo de opciones con el valor elegido, para listas que vienen de los datos.</summary>
public static class Marcar
{
    public static readonly DependencyProperty ValorProperty = DependencyProperty.RegisterAttached("Valor", typeof(object), typeof(Marcar), new PropertyMetadata(null, Cambio));
    public static object? GetValor(DependencyObject o) => o.GetValue(ValorProperty);
    public static void SetValor(DependencyObject o, object? v) => o.SetValue(ValorProperty, v);

    public static readonly DependencyProperty ElegidoProperty = DependencyProperty.RegisterAttached("Elegido", typeof(object), typeof(Marcar), new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.BindsTwoWayByDefault, Cambio));
    public static object? GetElegido(DependencyObject o) => o.GetValue(ElegidoProperty);
    public static void SetElegido(DependencyObject o, object? v) => o.SetValue(ElegidoProperty, v);

    private static void Cambio(DependencyObject o, DependencyPropertyChangedEventArgs e)
    {
        var boton = (ToggleButton)o;
        boton.Checked -= AlElegir;
        boton.IsChecked = GetValor(o) is { } v && Equals(v, GetElegido(o));
        boton.Checked += AlElegir;
    }

    private static void AlElegir(object sender, RoutedEventArgs e)
    {
        var o = (DependencyObject)sender;
        o.SetCurrentValue(ElegidoProperty, GetValor(o));
    }
}

/// <summary>
/// El cursor vuelve a la búsqueda después de tocar cualquier botón de la pantalla de venta, para que el
/// lector de código de barras siempre escriba ahí. Con Tab se puede salir igual.
/// </summary>
public static class FocoFijo
{
    public static readonly DependencyProperty ActivoProperty = DependencyProperty.RegisterAttached("Activo", typeof(bool), typeof(FocoFijo), new PropertyMetadata(false, (o, e) =>
    {
        if (o is not TextBox caja || e.NewValue is not true) return;
        MouseButtonEventHandler alSoltar = (_, _) => Volver(caja);
        Window? ventana = null;
        TextCompositionEventHandler alEscribir = (_, t) =>
        {
            // El lector pudo quedar escribiendo con el foco en un botón: lo escrito va a la búsqueda.
            if (caja.IsKeyboardFocused || !caja.IsVisible || !caja.IsEnabled || Keyboard.FocusedElement is TextBoxBase or PasswordBox || t.Text.Length == 0 || char.IsControl(t.Text[0]) || t.Text == " ") return;
            caja.Focus();
            caja.AppendText(t.Text);
            caja.CaretIndex = caja.Text.Length;
            t.Handled = true;
        };
        caja.Loaded += (_, _) =>
        {
            if (ventana is not null) return;
            ventana = Window.GetWindow(caja);
            ventana?.AddHandler(UIElement.MouseUpEvent, alSoltar, true);
            ventana?.AddHandler(UIElement.PreviewTextInputEvent, alEscribir, true);
        };
        caja.Unloaded += (_, _) =>
        {
            ventana?.RemoveHandler(UIElement.MouseUpEvent, alSoltar);
            ventana?.RemoveHandler(UIElement.PreviewTextInputEvent, alEscribir);
            ventana = null;
        };
    }));
    public static bool GetActivo(DependencyObject o) => (bool)o.GetValue(ActivoProperty);
    public static void SetActivo(DependencyObject o, bool v) => o.SetValue(ActivoProperty, v);

    private static void Volver(TextBox caja) => caja.Dispatcher.BeginInvoke(DispatcherPriority.Background, () =>
    {
        if (caja is { IsVisible: true, IsEnabled: true } && Keyboard.FocusedElement is not TextBoxBase and not PasswordBox) caja.Focus();
    });
}

/// <summary>Mantiene a la vista la última línea agregada.</summary>
public static class SeguirFinal
{
    public static readonly DependencyProperty ElementoProperty = DependencyProperty.RegisterAttached("Elemento", typeof(object), typeof(SeguirFinal), new PropertyMetadata(null, (o, e) =>
    {
        if (o is ListBox lista && e.NewValue is { } x) lista.Dispatcher.BeginInvoke(DispatcherPriority.Background, () => lista.ScrollIntoView(x));
    }));
    public static object? GetElemento(DependencyObject o) => o.GetValue(ElementoProperty);
    public static void SetElemento(DependencyObject o, object? v) => o.SetValue(ElementoProperty, v);
}

/// <summary>Reparte los flejes en columnas iguales que llenan todo el ancho.</summary>
public sealed class Gondola : Panel
{
    public static readonly DependencyProperty AnchoMinimoProperty = DependencyProperty.Register(nameof(AnchoMinimo), typeof(double), typeof(Gondola), new FrameworkPropertyMetadata(158.0, FrameworkPropertyMetadataOptions.AffectsMeasure));
    public double AnchoMinimo { get => (double)GetValue(AnchoMinimoProperty); set => SetValue(AnchoMinimoProperty, value); }

    private (int Columnas, double Ancho) Reparto(double total)
    {
        if (double.IsInfinity(total)) total = AnchoMinimo * 4;
        var columnas = Math.Max(1, (int)(total / AnchoMinimo));
        return (columnas, Math.Floor(total / columnas));
    }

    protected override Size MeasureOverride(Size disponible)
    {
        var (columnas, ancho) = Reparto(disponible.Width);
        double alto = 0, fila = 0;
        for (var i = 0; i < InternalChildren.Count; i++)
        {
            InternalChildren[i].Measure(new Size(ancho, double.PositiveInfinity));
            if (i % columnas == 0) { alto += fila; fila = 0; }
            fila = Math.Max(fila, InternalChildren[i].DesiredSize.Height);
        }
        return new Size(ancho * columnas, alto + fila);
    }

    protected override Size ArrangeOverride(Size final)
    {
        var (columnas, ancho) = Reparto(final.Width);
        double y = 0, fila = 0;
        for (var i = 0; i < InternalChildren.Count; i++)
        {
            if (i % columnas == 0) { y += fila; fila = 0; }
            var alto = InternalChildren[i].DesiredSize.Height;
            InternalChildren[i].Arrange(new Rect(i % columnas * ancho, y, ancho, alto));
            fila = Math.Max(fila, alto);
        }
        return final;
    }
}

/// <summary>Un botón con ícono y texto se anuncia en el lector de pantalla con su texto. Lo activa el estilo base.</summary>
public static class NombreAccesible
{
    public static readonly DependencyProperty AutoProperty = DependencyProperty.RegisterAttached("Auto", typeof(bool), typeof(NombreAccesible), new PropertyMetadata(false, (o, _) => { if (o is ButtonBase b) b.Loaded += AlCargar; }));
    public static bool GetAuto(DependencyObject o) => (bool)o.GetValue(AutoProperty);
    public static void SetAuto(DependencyObject o, bool v) => o.SetValue(AutoProperty, v);

    private static void AlCargar(object o, RoutedEventArgs e)
    {
        var boton = (ButtonBase)o;
        if (boton.Content is not Panel panel || BindingOperations.IsDataBound(boton, AutomationProperties.NameProperty) || AutomationProperties.GetName(boton).Length > 0) return;
        if (panel.Children.OfType<TextBlock>().FirstOrDefault() is { } texto) boton.SetBinding(AutomationProperties.NameProperty, new Binding(nameof(TextBlock.Text)) { Source = texto });
    }
}

using System.Windows.Input;
using System.Windows.Interop;

namespace Caja.Escritorio.Controles;

/// <summary>
/// Pantalla o cuadro donde lo único que se escribe con números es el PIN. La ventana le entrega cada número esté donde esté
/// el cursor: elegir un nombre o apretar un botón se lleva el foco, y así no se pierde la primera tecla.
/// </summary>
public interface IPidePin
{
    string Pin { get; set; }

    bool Escribir(string texto)
    {
        if (texto.Length == 0 || !texto.All(char.IsAsciiDigit)) return false;
        if (Pin.Length + texto.Length <= Dominio.Pin.Maximo) Pin += texto;
        return true;
    }

    bool Borrar()
    {
        if (Pin.Length > 0) Pin = Pin[..^1];
        return true;
    }
}

/// <summary>
/// Con «Bloq Num» apagado, el teclado numérico manda flechas en vez de números. En una caja siempre debe escribir números.
/// </summary>
public static class TecladoNumerico
{
    private const int TeclaExtendida = 1 << 24;

    /// <returns>El número o la coma de esa tecla, o vacío si es una flecha de verdad.</returns>
    public static string Numero(Key tecla, long datosDelMensaje) => (datosDelMensaje & TeclaExtendida) != 0 ? "" : tecla switch
    {
        Key.Insert => "0", Key.End => "1", Key.Down => "2", Key.PageDown => "3", Key.Left => "4",
        Key.Clear => "5", Key.Right => "6", Key.Home => "7", Key.Up => "8", Key.PageUp => "9", Key.Delete => ",", _ => "",
    };

    /// <summary>Escribe el número donde está el cursor. Devuelve falso si la tecla no era del teclado numérico.</summary>
    public static bool Escribir(KeyEventArgs e)
    {
        var mensaje = ComponentDispatcher.CurrentKeyboardMessage;
        if (mensaje.message == 0 || Keyboard.IsKeyToggled(Key.NumLock) || Keyboard.Modifiers != ModifierKeys.None) return false;
        if (Numero(e.Key, mensaje.lParam.ToInt64()) is not { Length: > 0 } numero || Keyboard.FocusedElement is not { } foco) return false;
        TextCompositionManager.StartComposition(new TextComposition(InputManager.Current, foco, numero));
        return true;
    }
}

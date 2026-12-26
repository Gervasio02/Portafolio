namespace Modernizador.Cuotas;

internal static class Dinero
{
    /// <summary>
    /// El tipo de dinero antiguo redondea a cuatro decimales en cada operación, y eso puede mover el resultado
    /// final en un peso (regla R13). Por eso se repite paso a paso.
    /// </summary>
    public static decimal A4(decimal valor) => Math.Round(valor, 4, MidpointRounding.AwayFromZero);

    /// <summary>Redondeo que ve el cliente: el medio sube (regla R12).</summary>
    public static decimal Redondear(decimal valor, bool decimales) =>
        Math.Round(valor, decimales ? 2 : 0, MidpointRounding.AwayFromZero);
}

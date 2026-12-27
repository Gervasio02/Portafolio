using System.Globalization;
using Modernizador.Cuotas;

namespace Modernizador.Comparador;

/// <param name="Cuota">Número de la cuota, o null si la diferencia es del crédito completo.</param>
internal sealed record Diferencia(int? Cuota, string Campo, string Esperado, string Obtenido);

/// <summary>
/// Tolerancia cero: número, vencimiento, capital, interés y saldo deben ser iguales. Dos montos son
/// iguales si valen lo mismo, aunque uno traiga ceros de más (1000 y 1000,00).
/// </summary>
internal static class Comparacion
{
    public static IReadOnlyList<Diferencia> Comparar(Resultado esperado, Resultado obtenido)
    {
        // El motivo no se compara: el módulo nuevo debe rechazar lo mismo, pero con un mensaje mejor.
        if (esperado.Rechazo != null && obtenido.Rechazo != null)
            return [];
        if (esperado.Rechazo != null || obtenido.Rechazo != null)
            return [new(null, "resultado", Describir(esperado), Describir(obtenido))];

        var diferencias = new List<Diferencia>();
        if (esperado.Cuotas.Count != obtenido.Cuotas.Count)
            diferencias.Add(new(null, "cantidad de cuotas", Texto(esperado.Cuotas.Count), Texto(obtenido.Cuotas.Count)));

        foreach (var (antes, ahora) in esperado.Cuotas.Zip(obtenido.Cuotas))
        {
            Agregar("número", antes.Numero, ahora.Numero);
            Agregar("vencimiento", antes.Vencimiento, ahora.Vencimiento);
            Agregar("capital", antes.Capital, ahora.Capital);
            Agregar("interés", antes.Interes, ahora.Interes);
            Agregar("saldo", antes.Saldo, ahora.Saldo);

            void Agregar<T>(string campo, T valorEsperado, T valorObtenido) where T : IFormattable
            {
                if (!EqualityComparer<T>.Default.Equals(valorEsperado, valorObtenido))
                    diferencias.Add(new(antes.Numero, campo, Texto(valorEsperado), Texto(valorObtenido)));
            }
        }
        return diferencias;
    }

    private static string Describir(Resultado resultado) =>
        resultado.Rechazo != null ? "rechazado (" + resultado.Rechazo + ")" : Texto(resultado.Cuotas.Count) + " cuotas";

    private static string Texto(IFormattable valor) =>
        valor.ToString(valor is DateOnly ? "yyyy-MM-dd" : null, CultureInfo.InvariantCulture);
}

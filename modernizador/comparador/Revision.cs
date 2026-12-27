using Modernizador.Cuotas;

namespace Modernizador.Comparador;

internal sealed record CasoRevisado(CasoGrabado Caso, Resultado Obtenido, IReadOnlyList<Diferencia> Diferencias)
{
    public int CuotasDistintas => Diferencias.Where(diferencia => diferencia.Cuota != null).Select(diferencia => diferencia.Cuota).Distinct().Count();

    /// <summary>Cuánto cambia lo que paga el cliente en todo el crédito.</summary>
    public decimal CambioEnElTotal => Total(Obtenido) - Total(Caso.Esperado);

    private static decimal Total(Resultado resultado) => resultado.Cuotas.Sum(cuota => cuota.Capital + cuota.Interes);
}

internal static class Revision
{
    /// <summary>Calcula cada caso con el motor y devuelve solo los que tienen diferencias.</summary>
    public static IReadOnlyList<CasoRevisado> Revisar(IMotor motor, IEnumerable<CasoGrabado> casos)
    {
        var distintos = new List<CasoRevisado>();
        foreach (var caso in casos)
        {
            var obtenido = motor.Calcular(caso.Credito);
            var diferencias = Comparacion.Comparar(caso.Esperado, obtenido);
            if (diferencias.Count > 0)
                distintos.Add(new(caso, obtenido, diferencias));
        }
        return distintos;
    }
}

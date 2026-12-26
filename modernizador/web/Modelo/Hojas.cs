using Modernizador.Comparador;
using Modernizador.Cuotas;

namespace Modernizador.Web;

/// <summary>Las dos tablas de un crédito, la antigua y la nueva, listas para ponerlas una sobre otra.</summary>
internal sealed record Hojas(string NombreAntiguo, string NombreNuevo, Calculo Antiguo, Calculo Nuevo)
{
    private readonly HashSet<(int, string)> _distintas = [];

    public IReadOnlyList<Diferencia> Diferencias { get; private init; } = [];

    public bool Decimales { get; private init; }

    /// <summary>Cuántas letras ocupa el monto más largo: de eso depende el ancho mínimo de las dos hojas, que debe ser el mismo.</summary>
    public int MontoMasLargo => Antiguo.Resultado.Cuotas.Concat(Nuevo.Resultado.Cuotas)
        .SelectMany(cuota => new[] { cuota.Capital, cuota.Interes, cuota.Capital + cuota.Interes, cuota.Saldo })
        .Select(monto => Textos.Monto(monto, Decimales).Length).DefaultIfEmpty().Max();

    /// <summary>El antiguo entrega una tabla y el nuevo la rechaza: la única diferencia aprobada.</summary>
    public bool SoloRechazaElNuevo => Antiguo.Resultado.Rechazo == null && Nuevo.Resultado.Rechazo != null;

    /// <summary>Cuánto más, o menos, se paga en todo el crédito con la hoja nueva.</summary>
    public decimal CambioEnElTotal => Total(Nuevo) - Total(Antiguo);

    public bool Distinta(int cuota, string campo) => _distintas.Contains((cuota, campo));

    private static decimal Total(Calculo calculo) => calculo.Resultado.Cuotas.Sum(cuota => cuota.Capital + cuota.Interes);

    public static Hojas Comparar(string nombreAntiguo, string nombreNuevo, Calculo antiguo, Calculo nuevo)
    {
        var diferencias = Comparacion.Comparar(antiguo.Resultado, nuevo.Resultado);
        var hojas = new Hojas(nombreAntiguo, nombreNuevo, antiguo, nuevo)
        {
            Diferencias = diferencias,
            Decimales = antiguo.Resultado.Cuotas.Concat(nuevo.Resultado.Cuotas)
                .Any(cuota => decimal.Truncate(cuota.Capital) != cuota.Capital || decimal.Truncate(cuota.Interes) != cuota.Interes),
        };
        foreach (var diferencia in diferencias.Where(diferencia => diferencia.Cuota != null))
            hojas._distintas.Add((diferencia.Cuota!.Value, diferencia.Campo));
        foreach (var (antes, ahora) in antiguo.Resultado.Cuotas.Zip(nuevo.Resultado.Cuotas))
            if (antes.Capital + antes.Interes != ahora.Capital + ahora.Interes)
                hojas._distintas.Add((antes.Numero, "total"));
        return hojas;
    }
}

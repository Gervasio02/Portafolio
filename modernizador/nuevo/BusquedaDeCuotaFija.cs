using static Modernizador.Cuotas.Dinero;

namespace Modernizador.Cuotas;

/// <summary>
/// Parte de la fórmula estándar y la corrige por intentos hasta que el crédito termina en cero (regla R16). El
/// sistema antiguo repetía la búsqueda completa en cada cuota; aquí se hace una sola vez.
/// </summary>
internal static class BusquedaDeCuotaFija
{
    private const int MaximoDeIntentos = 1000;

    /// <returns>La cuota sin redondear, y si con ella el crédito queda pagado o le falta menos de una cuota.</returns>
    public static (decimal Cuota, bool Calza) Buscar(Credito credito, Periodo periodo, Interes interes, IReadOnlyList<DateOnly> vencimientosMovidos)
    {
        var monto = A4(credito.Monto);
        var numero = credito.Cuotas - credito.Gracia;
        var periodosPorAnio = periodo.PeriodosPorAnio(credito.PrimerVencimiento);
        var tasaPorPeriodo = (double)credito.TasaAnual / 100 / periodosPorAnio;
        var cuota = credito.TasaAnual == 0
            ? monto / numero
            : (decimal)tasaPorPeriodo * monto / (decimal)(1 - 1 / Math.Pow(1 + tasaPorPeriodo, numero));

        decimal restante;
        var intentos = 0;
        do
        {
            restante = monto;
            // Con las fechas ya movidas, aunque después el interés se cobre con las originales (regla R18).
            foreach (var vencimiento in vencimientosMovidos.Skip(credito.Gracia))
                restante = A4(restante - A4(A4(cuota) - interes.DeLaCuota(restante, vencimiento)));
            cuota += restante * credito.TasaAnual / (decimal)periodosPorAnio / 100 / numero;
        }
        while (Math.Abs(restante) > 0.01m && ++intentos < MaximoDeIntentos);

        // Con tasa y plazo altos, cada intento se aleja más (regla R17). Un resto menor que una cuota es normal.
        return (cuota, Math.Abs(restante) <= Math.Abs(cuota));
    }
}

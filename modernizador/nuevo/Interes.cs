using static Modernizador.Cuotas.Dinero;

namespace Modernizador.Cuotas;

internal sealed class Interes(Credito credito, Periodo periodo, Calendario calendario)
{
    public decimal DeLaCuota(decimal saldo, DateOnly vencimiento) => Redondear(
        credito.Tipo == TipoDeCredito.InteresPlano ? Plano() : SobreSaldo(saldo, vencimiento, periodo.DiasDeInteres(vencimiento)),
        credito.Decimales);

    /// <summary>Interés de la primera cuota cuando se cobran los días reales desde la entrega (reglas R05 y R06).</summary>
    public decimal DeLaPrimeraPorDias(decimal saldo)
    {
        var vencimiento = credito.PrimerVencimiento;
        decimal interes;
        if (credito.Tipo == TipoDeCredito.InteresPlano)
        {
            interes = Plano();
            if (credito.PrimerInteresReal)
                interes = A4(A4(interes * Periodo.Entre(credito.Entrega, vencimiento))
                    / Periodo.Entre(credito.Entrega, periodo.Siguiente(credito.Entrega)));
        }
        else
        {
            interes = SobreSaldo(saldo, vencimiento, periodo.DiasHastaLaPrimera(
                credito.Entrega, vencimiento, fecha => calendario.Mover(fecha, credito.DiaInhabil)));
        }
        return Redondear(interes, credito.Decimales);
    }

    /// <summary>Sobre el monto inicial y sin mirar los días del mes (regla R09).</summary>
    private decimal Plano() =>
        A4(A4(credito.Monto) * credito.TasaAnual / (decimal)periodo.PeriodosPorAnio(credito.PrimerVencimiento) / 100);

    private decimal SobreSaldo(decimal saldo, DateOnly vencimiento, int dias) =>
        A4(A4(A4(A4(saldo * credito.TasaAnual) / 100) * dias) / periodo.DiasDelAnio(vencimiento));
}

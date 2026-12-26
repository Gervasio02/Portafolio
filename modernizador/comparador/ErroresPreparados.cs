using OpenCBS.CoreDomain.Contracts.Loans.Installments;
using OpenCBS.Engine.Interfaces;
using OpenCBS.Engine.PeriodPolicy;
using OpenCBS.Engine.RoundingPolicy;

namespace Modernizador.Comparador;

internal sealed record ErrorPreparado(string Id, string Nombre, string Descripcion, Action<IScheduleConfiguration> Alterar);

/// <summary>Cuatro errores típicos de una migración. Cada uno cambia una sola pieza del motor antiguo.</summary>
internal static class ErroresPreparados
{
    public static readonly IReadOnlyList<ErrorPreparado> Lista =
    [
        new("redondeo-bancario", "Redondeo bancario",
            "`Math.Round` de .NET lleva el medio al número par; el sistema antiguo lo sube.",
            configuracion => configuracion.RoundingPolicy = new RedondeoBancario(configuracion.RoundingPolicy is TwoDecimalRoundingPolicy ? 2 : 0)),
        new("sin-ajuste", "Sin ajuste final",
            "Falta sumar a una cuota lo que se perdió al redondear las demás.",
            configuracion => configuracion.AdjustmentPolicy = new SinAjuste()),
        new("arrastre", "Días inhábiles que arrastran",
            "La cuota siguiente se cuenta desde la fecha ya movida, no desde la original.",
            configuracion => configuracion.PeriodPolicy = new Arrastre(configuracion.PeriodPolicy, configuracion.DateShiftPolicy)),
        new("fin-de-mes", "Fin de mes «arreglado»",
            "Un crédito que vence el 31 vuelve al 31 después de febrero. Parece mejor, pero cambia fechas e intereses.",
            configuracion =>
            {
                // Solo los períodos de un mes avanzan por calendario; los demás cuentan días.
                if (configuracion.PeriodPolicy is MonthlyPeriodPolicy or Monthly30DayPeriodPolicy)
                    configuracion.PeriodPolicy = new VuelveAFinDeMes(configuracion.PeriodPolicy, configuracion.PreferredFirstInstallmentDate.Day);
            }),
    ];

    private sealed class RedondeoBancario(int decimales) : IRoundingPolicy
    {
        public decimal Round(decimal amount) => Math.Round(amount, decimales, MidpointRounding.ToEven);
    }

    private sealed class SinAjuste : IAdjustmentPolicy
    {
        public void Adjust(List<Installment> schedule, IScheduleConfiguration configuration)
        {
        }
    }

    private sealed class Arrastre(IPeriodPolicy original, IDateShiftPolicy mover) : PeriodoAlterado(original)
    {
        public override DateTime GetNextDate(DateTime date) => base.GetNextDate(mover.ShiftDate(date));
    }

    private sealed class VuelveAFinDeMes(IPeriodPolicy original, int dia) : PeriodoAlterado(original)
    {
        public override DateTime GetNextDate(DateTime date)
        {
            var siguiente = base.GetNextDate(date);
            // Solo corrige las fechas que un mes corto recortó; las demás siguen igual.
            if (date.Day >= dia || date.Day < DateTime.DaysInMonth(date.Year, date.Month))
                return siguiente;
            return new(siguiente.Year, siguiente.Month, Math.Min(dia, DateTime.DaysInMonth(siguiente.Year, siguiente.Month)));
        }
    }

    private abstract class PeriodoAlterado(IPeriodPolicy original) : IPeriodPolicy
    {
        public virtual DateTime GetNextDate(DateTime date) => original.GetNextDate(date);

        public DateTime GetNextRepaymentDate(DateTime date, IDateShiftPolicy shiftPolicy) => original.GetNextRepaymentDate(date, shiftPolicy);

        public DateTime GetPreviousDate(DateTime date) => original.GetPreviousDate(date);

        public int GetNumberOfDays(DateTime date) => original.GetNumberOfDays(date);

        public int GetNumberOfDays(Installment instalment, IDateShiftPolicy shiftPolicy) => original.GetNumberOfDays(instalment, shiftPolicy);

        public double GetNumberOfPeriodsInYear(DateTime date, IYearPolicy yearPolicy) => original.GetNumberOfPeriodsInYear(date, yearPolicy);
    }
}

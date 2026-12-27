using System.Collections.Frozen;

namespace Modernizador.Cuotas;

/// <summary>Fines de semana y feriados. Es una entrada del cálculo, no un ajuste compartido.</summary>
public sealed class Calendario(IEnumerable<DateOnly> feriados)
{
    private readonly FrozenSet<DateOnly> _feriados = feriados.ToFrozenSet();

    public bool EsInhabil(DateOnly fecha) =>
        fecha.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday || _feriados.Contains(fecha);

    public DateOnly Mover(DateOnly fecha, DiaInhabil como)
    {
        if (como == DiaInhabil.NoMover)
            return fecha;
        while (EsInhabil(fecha))
            fecha = fecha.AddDays(como == DiaInhabil.Adelantar ? -1 : 1);
        return fecha;
    }
}

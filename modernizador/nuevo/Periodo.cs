namespace Modernizador.Cuotas;

/// <summary>
/// Cuánto dura cada cuota y cuántos días se cobran. Solo el período de un mes sigue el calendario; los demás
/// se convierten a días, con meses de 30 (regla R02).
/// </summary>
internal sealed class Periodo
{
    private readonly bool _mensual;
    private readonly bool _mesDe30;
    private readonly bool _anioDe360;
    private readonly int _dias;

    public Periodo(Credito credito)
    {
        _mensual = credito is { Meses: 1, Dias: 0 };
        // La base 30/… solo existe en cuotas mensuales (regla R08).
        _mesDe30 = _mensual && credito.BaseDias is BaseDeDias.Treinta360 or BaseDeDias.TreintaReal;
        _anioDe360 = credito.BaseDias is BaseDeDias.Treinta360 or BaseDeDias.Real360;
        _dias = credito.Meses * 30 + credito.Dias;
    }

    /// <summary>Cada fecha sale de la anterior: después de un 28 de febrero no vuelve al 31 (regla R01).</summary>
    public DateOnly Siguiente(DateOnly fecha) => _mensual ? fecha.AddMonths(1) : fecha.AddDays(_dias);

    /// <summary>Días que se cobran en una cuota: un período hacia atrás desde el vencimiento (regla R04).</summary>
    public int DiasDeInteres(DateOnly vencimiento) =>
        _mesDe30 ? 30 : _mensual ? Entre(vencimiento.AddMonths(-1), vencimiento) : _dias;

    /// <summary>Días reales desde la entrega hasta la primera cuota.</summary>
    public int DiasHastaLaPrimera(DateOnly entrega, DateOnly vencimiento, Func<DateOnly, DateOnly> mover)
    {
        if (!_mesDe30)
            return Entre(mover(entrega), mover(vencimiento));
        return vencimiento == entrega.AddMonths(1) ? 30 : Entre(entrega, vencimiento);
    }

    /// <summary>365 o 366 según la fecha de vencimiento, aunque el período cruce el año (regla R07).</summary>
    public int DiasDelAnio(DateOnly fecha) => _anioDe360 ? 360 : DateTime.IsLeapYear(fecha.Year) ? 366 : 365;

    public double PeriodosPorAnio(DateOnly fecha) => _mensual ? 12 : (double)DiasDelAnio(fecha) / _dias;

    public static int Entre(DateOnly desde, DateOnly hasta) => hasta.DayNumber - desde.DayNumber;
}

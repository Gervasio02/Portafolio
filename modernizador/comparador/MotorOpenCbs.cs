using Modernizador.Cuotas;
using Modernizador.Grabador;
using OpenCBS.Engine;
using OpenCBS.Engine.Interfaces;
using OpenCBS.Enums;
using DiaInhabil = Modernizador.Cuotas.DiaInhabil;
using DiaInhabilAntiguo = Modernizador.Grabador.DiaInhabil;

namespace Modernizador.Comparador;

/// <summary>
/// El motor antiguo detrás de <see cref="IMotor"/>. Con una alteración, reemplaza una sola de sus
/// políticas: así se prueba que el comparador detecta errores de migración. No es apto para dos
/// cálculos a la vez (regla R22 del diagnóstico).
/// </summary>
internal sealed class MotorOpenCbs(Action<IScheduleConfiguration>? alterar = null) : IMotor
{
    private readonly OctopusScheduleConfigurationFactory _fabrica = MotorAntiguo.CrearFabrica();

    public Resultado Calcular(Credito credito) => Calcular(AlAntiguo(credito));

    public Resultado Calcular(Caso caso)
    {
        try
        {
            var configuracion = MotorAntiguo.Configurar(caso, _fabrica);
            alterar?.Invoke(configuracion);
            var cuotas = new ScheduleBuilder().BuildSchedule(configuracion);
            return new([.. cuotas.Select(cuota => new Cuota(
                cuota.Number,
                DateOnly.FromDateTime(cuota.ExpectedDate),
                cuota.CapitalRepayment.Value,
                cuota.InterestsRepayment.Value,
                cuota.OLB.Value))]);
        }
        catch (Exception error) when (error is ArgumentException or ArithmeticException)
        {
            return Resultado.Rechazado(error.GetType().Name);
        }
    }

    public static Credito AlNuevo(Caso caso) => new()
    {
        Tipo = Nuevo(Tipos, caso.Tipo),
        BaseDias = Nuevo(Bases, caso.BaseDias),
        DiaInhabil = Nuevo(DiasInhabiles, caso.DiaInhabil),
        Ajuste = Nuevo(Ajustes, caso.Ajuste),
        Monto = caso.Monto,
        TasaAnual = caso.TasaAnual,
        Cuotas = caso.Cuotas,
        Entrega = DateOnly.FromDateTime(caso.Inicio),
        PrimerVencimiento = DateOnly.FromDateTime(caso.PrimerVencimiento),
        Meses = caso.Meses,
        Dias = caso.Dias,
        Gracia = caso.Gracia,
        InteresEnGracia = caso.InteresEnGracia,
        PrimerInteresReal = caso.PrimerInteresReal,
        Decimales = caso.Decimales,
    };

    private static Caso AlAntiguo(Credito credito) => new()
    {
        Tipo = Tipos[credito.Tipo],
        BaseDias = Bases[credito.BaseDias],
        DiaInhabil = DiasInhabiles[credito.DiaInhabil],
        Ajuste = Ajustes[credito.Ajuste],
        Monto = credito.Monto,
        TasaAnual = credito.TasaAnual,
        Cuotas = credito.Cuotas,
        Inicio = credito.Entrega.ToDateTime(TimeOnly.MinValue),
        PrimerVencimiento = credito.PrimerVencimiento.ToDateTime(TimeOnly.MinValue),
        Meses = credito.Meses,
        Dias = credito.Dias,
        Gracia = credito.Gracia,
        InteresEnGracia = credito.InteresEnGracia,
        PrimerInteresReal = credito.PrimerInteresReal,
        Decimales = credito.Decimales,
    };

    private static readonly Dictionary<TipoDeCredito, OLoanTypes> Tipos = new()
    {
        [TipoDeCredito.InteresPlano] = OLoanTypes.Flat,
        [TipoDeCredito.CapitalFijo] = OLoanTypes.DecliningFixedPrincipal,
        [TipoDeCredito.CuotaFija] = OLoanTypes.DecliningFixedInstallments,
    };

    private static readonly Dictionary<BaseDeDias, OInterestScheme> Bases = new()
    {
        [BaseDeDias.RealReal] = OInterestScheme.ActualActual,
        [BaseDeDias.Real360] = OInterestScheme.Actual360,
        [BaseDeDias.TreintaReal] = OInterestScheme.ThirtyActual,
        [BaseDeDias.Treinta360] = OInterestScheme.Thirty360,
    };

    private static readonly Dictionary<DiaInhabil, DiaInhabilAntiguo> DiasInhabiles = new()
    {
        [DiaInhabil.NoMover] = DiaInhabilAntiguo.NoMover,
        [DiaInhabil.Adelantar] = DiaInhabilAntiguo.Antes,
        [DiaInhabil.Atrasar] = DiaInhabilAntiguo.Despues,
    };

    private static readonly Dictionary<AjusteFinal, ORoundingType> Ajustes = new()
    {
        [AjusteFinal.UltimaCuota] = ORoundingType.End,
        [AjusteFinal.PrimeraCuota] = ORoundingType.Begin,
        [AjusteFinal.Aproximado] = ORoundingType.Approximate,
    };

    private static TNuevo Nuevo<TNuevo, TAntiguo>(Dictionary<TNuevo, TAntiguo> pares, TAntiguo valor) where TNuevo : notnull =>
        pares.Single(par => EqualityComparer<TAntiguo>.Default.Equals(par.Value, valor)).Key;
}

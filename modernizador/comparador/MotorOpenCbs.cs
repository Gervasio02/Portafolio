using Modernizador.Grabador;
using OpenCBS.Engine;
using OpenCBS.Engine.Interfaces;
using OpenCBS.Enums;

namespace Modernizador.Comparador;

/// <summary>
/// El motor antiguo detrás de <see cref="IMotor"/>. Con una alteración, reemplaza una sola de sus
/// políticas: así se prueba que el comparador detecta errores de migración antes de que exista el
/// módulo nuevo. No es apto para dos cálculos a la vez (regla R22 del diagnóstico).
/// </summary>
internal sealed class MotorOpenCbs(string nombre, Action<IScheduleConfiguration>? alterar = null) : IMotor
{
    private readonly OctopusScheduleConfigurationFactory _fabrica = MotorAntiguo.CrearFabrica();

    public string Nombre => nombre;

    public Resultado Calcular(Credito credito)
    {
        try
        {
            var configuracion = MotorAntiguo.Configurar(Traducir(credito), _fabrica);
            alterar?.Invoke(configuracion);
            var cuotas = new ScheduleBuilder().BuildSchedule(configuracion);
            return new(cuotas.Select(cuota => new Cuota(
                cuota.Number,
                DateOnly.FromDateTime(cuota.ExpectedDate),
                cuota.CapitalRepayment.Value,
                cuota.InterestsRepayment.Value,
                cuota.OLB.Value)).ToList());
        }
        catch (Exception error) when (error is ArgumentException or OverflowException)
        {
            return Resultado.Rechazado(error.GetType().Name);
        }
    }

    private static Caso Traducir(Credito credito) => new()
    {
        Tipo = Valor<OLoanTypes>(credito.Tipo, Nombres.De, OLoanTypes.Flat, OLoanTypes.DecliningFixedPrincipal, OLoanTypes.DecliningFixedInstallments),
        BaseDias = Valor(credito.BaseDias, Nombres.De, Enum.GetValues<OInterestScheme>()),
        DiaInhabil = Valor(credito.DiaInhabil, Nombres.De, Enum.GetValues<DiaInhabil>()),
        Ajuste = Valor(credito.Ajuste, Nombres.De, Enum.GetValues<ORoundingType>()),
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

    private static T Valor<T>(string nombre, Func<T, string> nombrar, params T[] opciones)
    {
        foreach (var opcion in opciones)
            if (nombrar(opcion) == nombre)
                return opcion;
        throw new InvalidDataException("Opción desconocida: " + nombre);
    }
}

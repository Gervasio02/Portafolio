using Modernizador.Cuotas;

namespace Modernizador.Comparador;

internal sealed record CasoGrabado(string Id, string Grupo, Credito Credito, Resultado Esperado);

/// <summary>Antiguo y nuevo se usan detrás de esta misma interfaz.</summary>
internal interface IMotor
{
    Resultado Calcular(Credito credito);
}

internal sealed class MotorNuevo(Calendario calendario) : IMotor
{
    public Resultado Calcular(Credito credito) => CalculadoraDeCuotas.Calcular(credito, calendario);
}

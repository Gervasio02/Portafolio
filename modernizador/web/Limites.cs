namespace Modernizador.Web;

/// <summary>Topes de la demostración. El de cuotas existe porque el motor antiguo es lento en cuota fija.</summary>
public sealed class Limites
{
    public int Cuotas { get; init; } = 48;

    public decimal Monto { get; init; } = 10_000_000m;

    public decimal Tasa { get; init; } = 200m;

    /// <summary>Por dirección IP. Cero desactiva el límite, solo para las pruebas.</summary>
    public int CalculosPorMinuto { get; init; } = 40;

    /// <summary>Cuántos cálculos pueden esperar al motor antiguo, que atiende de a uno.</summary>
    public int EnEspera { get; init; } = 8;

    public int SegundosDeEspera { get; init; } = 10;
}

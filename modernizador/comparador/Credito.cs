namespace Modernizador.Comparador;

/// <summary>Las opciones se guardan con los nombres de los archivos de casos, sin clases de OpenCBS.</summary>
internal sealed record Credito(
    string Tipo,
    decimal Monto,
    decimal TasaAnual,
    int Cuotas,
    DateOnly Entrega,
    DateOnly PrimerVencimiento,
    int Meses,
    int Dias,
    string BaseDias,
    int Gracia,
    bool InteresEnGracia,
    bool PrimerInteresReal,
    string DiaInhabil,
    string Ajuste,
    bool Decimales);

internal sealed record Cuota(int Numero, DateOnly Vencimiento, decimal Capital, decimal Interes, decimal Saldo);

/// <summary>Una tabla de cuotas o, si el motor no pudo calcular, el motivo del rechazo.</summary>
internal sealed record Resultado(IReadOnlyList<Cuota> Cuotas, string? Rechazo = null)
{
    public static Resultado Rechazado(string motivo) => new([], motivo);
}

internal sealed record CasoGrabado(string Id, string Grupo, Credito Credito, Resultado Esperado);

/// <summary>Antiguo y nuevo se usan detrás de esta misma interfaz.</summary>
internal interface IMotor
{
    string Nombre { get; }

    Resultado Calcular(Credito credito);
}

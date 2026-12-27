namespace Modernizador.Cuotas;

public enum TipoDeCredito { InteresPlano, CapitalFijo, CuotaFija }

public enum BaseDeDias { RealReal, Real360, TreintaReal, Treinta360 }

public enum DiaInhabil { NoMover, Adelantar, Atrasar }

/// <summary>Cuota que recibe la diferencia por redondeo. «Aproximado» viene del sistema antiguo y equivale a la última.</summary>
public enum AjusteFinal { UltimaCuota, PrimeraCuota, Aproximado }

public sealed record Credito
{
    public required TipoDeCredito Tipo { get; init; }

    public required decimal Monto { get; init; }

    /// <summary>En porcentaje: 24 es 24 % anual.</summary>
    public required decimal TasaAnual { get; init; }

    public required int Cuotas { get; init; }

    public required DateOnly Entrega { get; init; }

    public required DateOnly PrimerVencimiento { get; init; }

    public int Meses { get; init; } = 1;

    public int Dias { get; init; }

    public BaseDeDias BaseDias { get; init; }

    /// <summary>Primeras cuotas en que no se paga capital.</summary>
    public int Gracia { get; init; }

    /// <summary>
    /// Cobra interés durante la gracia. Regla R05: si no hay gracia, hace que la primera cuota cobre los
    /// días reales desde la entrega.
    /// </summary>
    public bool InteresEnGracia { get; init; }

    /// <summary>Regla R06: solo actúa en interés plano, sin gracia y con <see cref="InteresEnGracia"/>.</summary>
    public bool PrimerInteresReal { get; init; }

    public DiaInhabil DiaInhabil { get; init; }

    public AjusteFinal Ajuste { get; init; }

    /// <summary>Con dos decimales; si no, en pesos enteros.</summary>
    public bool Decimales { get; init; }
}

/// <param name="Saldo">Capital pendiente antes de pagar esta cuota.</param>
public sealed record Cuota(int Numero, DateOnly Vencimiento, decimal Capital, decimal Interes, decimal Saldo);

/// <summary>Una tabla de cuotas o, si el crédito no se puede calcular, el motivo del rechazo.</summary>
public sealed record Resultado(IReadOnlyList<Cuota> Cuotas, string? Rechazo = null)
{
    public static Resultado Rechazado(string motivo) => new([], motivo);
}

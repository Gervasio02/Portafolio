namespace Modernizador.Cuotas;

/// <summary>
/// Créditos que no se calculan. El sistema antiguo rechazaba algunos con un error genérico y aceptaba otros sin
/// sentido; Gervasio decidió rechazarlos todos con un motivo claro (decisión D del diagnóstico).
/// </summary>
internal static class Validacion
{
    public static string? Motivo(Credito credito) => credito switch
    {
        { Monto: <= 0 } => "El monto debe ser mayor que cero.",
        { TasaAnual: < 0 } => "La tasa no puede ser negativa.",
        { Cuotas: < 1 } => "El crédito debe tener al menos una cuota.",
        { Gracia: < 0 } => "Las cuotas de gracia no pueden ser negativas.",
        _ when credito.Gracia >= credito.Cuotas => "Las cuotas de gracia deben ser menos que las cuotas del crédito.",
        _ when credito.Meses < 0 || credito.Dias < 0 || credito is { Meses: 0, Dias: 0 } => "El período entre cuotas debe durar al menos un día.",
        _ when credito.PrimerVencimiento < credito.Entrega => "La primera cuota no puede vencer antes de la entrega.",
        _ => null,
    };
}

using Modernizador.Cuotas;

namespace Modernizador.Web;

/// <param name="Nota">Qué mirar en el resultado.</param>
/// <param name="Regla">La regla del diagnóstico que lo explica.</param>
internal sealed record Ejemplo(string Id, string Nombre, Credito Credito, string Nota, string Regla);

/// <summary>Créditos ficticios para probar sin llenar el formulario.</summary>
internal static class Ejemplos
{
    public static readonly Credito Base = new()
    {
        Tipo = TipoDeCredito.CuotaFija,
        Monto = 1_000_000m,
        TasaAnual = 24m,
        Cuotas = 6,
        Entrega = new(2026, 1, 15),
        PrimerVencimiento = new(2026, 2, 15),
    };

    public static readonly IReadOnlyList<Ejemplo> Lista =
    [
        new("seis-cuotas", "Seis cuotas iguales", Base,
            "La cuota sale pareja aunque los meses tengan distintos días. El antiguo la busca por intentos: la fórmula de manual daría 178.526.", "R16"),
        new("fin-de-mes", "Vence el 31", Base with { Entrega = new(2025, 12, 31), PrimerVencimiento = new(2026, 1, 31) },
            "En febrero el vencimiento pasa al 28 y nunca más vuelve al 31. El nuevo lo copia a propósito.", "R01"),
        new("gracia", "Dos cuotas de gracia", Base with { Tipo = TipoDeCredito.CapitalFijo, Gracia = 2 },
            "Las dos primeras cuotas quedan en cero. El interés de esos meses no se cobra después: se pierde.", "R10"),
        new("feriado", "Cae en feriado", Base with { Tipo = TipoDeCredito.CapitalFijo, Entrega = new(2026, 4, 1), PrimerVencimiento = new(2026, 5, 1), DiaInhabil = DiaInhabil.Atrasar },
            "El 1 de mayo es feriado y lo sigue un fin de semana, así que la cuota pasa al 4. La siguiente vuelve al día 1.", "R03"),
        new("cuota-negativa", "Cuota negativa", Base with { Tipo = TipoDeCredito.CapitalFijo, Monto = 600m, Cuotas = 44 },
            "Son 600 pesos en 44 cuotas: el redondeo de cada una cobra de más y la última termina bajo cero.", "R14"),
        new("tasa-alta", "Tasa muy alta", Base with { TasaAnual = 120m, Cuotas = 48 },
            "El antiguo termina con una cuota de −40.264.089 y no avisa. El nuevo dice que no puede calcularlo.", "R17"),
        new("monto-cero", "Monto en cero", Base with { Monto = 0m },
            "El antiguo entrega una tabla llena de ceros. El nuevo explica qué dato está mal.", "R19"),
    ];
}

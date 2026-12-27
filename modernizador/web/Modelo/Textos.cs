using System.Globalization;
using Modernizador.Comparador;
using Modernizador.Cuotas;

namespace Modernizador.Web;

/// <summary>Cómo se escriben en la página las opciones, los montos y las fechas.</summary>
internal static class Textos
{
    private static readonly NumberFormatInfo Chile = new() { NumberGroupSeparator = ".", NumberDecimalSeparator = "," };

    public static readonly IReadOnlyList<(string Clave, string Nombre, TipoDeCredito Valor)> Tipos =
    [
        ("cuota-fija", "Cuota fija", TipoDeCredito.CuotaFija),
        ("capital-fijo", "Capital fijo", TipoDeCredito.CapitalFijo),
        ("interes-plano", "Interés plano", TipoDeCredito.InteresPlano),
    ];

    public static readonly IReadOnlyList<(string Clave, string Nombre, (int Meses, int Dias) Valor)> Periodos =
    [
        ("mes", "Cada mes", (1, 0)),
        ("dia", "Cada día", (0, 1)),
        ("14-dias", "Cada 14 días", (0, 14)),
        ("trimestre", "Cada tres meses", (3, 0)),
        ("semestre", "Cada seis meses", (6, 0)),
        ("vacio", "Sin período", (0, 0)),
    ];

    public static readonly IReadOnlyList<(string Clave, string Nombre, BaseDeDias Valor)> Bases =
    [
        ("real-real", "Días reales, año real", BaseDeDias.RealReal),
        ("real-360", "Días reales, año de 360", BaseDeDias.Real360),
        ("30-real", "Mes de 30, año real", BaseDeDias.TreintaReal),
        ("30-360", "Mes de 30, año de 360", BaseDeDias.Treinta360),
    ];

    public static readonly IReadOnlyList<(string Clave, string Nombre, DiaInhabil Valor)> DiasInhabiles =
    [
        ("no-mover", "Dejar la fecha", DiaInhabil.NoMover),
        ("adelantar", "Adelantar al hábil anterior", DiaInhabil.Adelantar),
        ("atrasar", "Atrasar al hábil siguiente", DiaInhabil.Atrasar),
    ];

    public static readonly IReadOnlyList<(string Clave, string Nombre, AjusteFinal Valor)> Ajustes =
    [
        ("ultima", "En la última cuota", AjusteFinal.UltimaCuota),
        ("primera", "En la primera cuota", AjusteFinal.PrimeraCuota),
    ];

    public static string Monto(decimal monto) => monto.ToString("#,0.####", Chile);

    /// <summary>Todos los montos de una tabla con la misma cantidad de decimales, para que calcen al superponerlas.</summary>
    public static string Monto(decimal monto, bool decimales) => monto.ToString(decimales ? "#,0.00##" : "#,0.####", Chile);

    public static string Fecha(DateOnly fecha) => fecha.ToString("dd-MM-yy", CultureInfo.InvariantCulture);

    public static string FechaLarga(DateOnly fecha) => $"{fecha.Day} de {Meses[fecha.Month - 1]} de {fecha.Year}";

    private static readonly string[] Meses =
        ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

    public static string Tiempo(TimeSpan tiempo) => tiempo.TotalMilliseconds switch
    {
        < 1 => "menos de 1 ms",
        var ms => ms.ToString("#,0", Chile) + " ms",
    };

    public static string Plural(int cantidad, string uno, string varios) => cantidad.ToString("#,0", Chile) + " " + (cantidad == 1 ? uno : varios);

    public static string Credito(Credito credito)
    {
        var tipo = Tipos.First(opcion => opcion.Valor == credito.Tipo).Nombre;
        var periodo = Periodos.FirstOrDefault(opcion => opcion.Valor == (credito.Meses, credito.Dias)).Nombre?.ToLowerInvariant()
            ?? $"cada {credito.Meses} meses y {credito.Dias} días";
        var detalles = new List<string> { $"{Monto(credito.Monto)} al {Monto(credito.TasaAnual)} % anual en {Plural(credito.Cuotas, "cuota", "cuotas")}", periodo + " desde el " + FechaLarga(credito.PrimerVencimiento) };
        if (credito.Gracia > 0)
            detalles.Add(credito.Gracia.ToString(CultureInfo.InvariantCulture) + " de gracia");
        if (credito.DiaInhabil != DiaInhabil.NoMover)
            detalles.Add(credito.DiaInhabil == DiaInhabil.Adelantar ? "se adelanta si cae en día inhábil" : "se atrasa si cae en día inhábil");
        return tipo + ": " + string.Join(", ", detalles);
    }

    /// <summary>«La cuota 3 vence el 29-03-2026 en vez del 28-03-2026.»</summary>
    public static string Diferencia(Diferencia diferencia) => diferencia switch
    {
        { Cuota: null } => $"El {diferencia.Campo}: {diferencia.Esperado} en el antiguo, {diferencia.Obtenido} en el nuevo.",
        { Campo: "vencimiento" } => $"La cuota {diferencia.Cuota} vence el {DeIso(diferencia.Obtenido)} en vez del {DeIso(diferencia.Esperado)}.",
        { Campo: "saldo" } => $"La cuota {diferencia.Cuota} parte con un saldo de {DeInvariante(diferencia.Obtenido)} en vez de {DeInvariante(diferencia.Esperado)}.",
        _ => $"La cuota {diferencia.Cuota} cobra {DeInvariante(diferencia.Obtenido)} de {diferencia.Campo} en vez de {DeInvariante(diferencia.Esperado)}.",
    };

    private static string DeIso(string fecha) => FechaLarga(DateOnly.ParseExact(fecha, "yyyy-MM-dd", CultureInfo.InvariantCulture));

    private static string DeInvariante(string numero) => Monto(decimal.Parse(numero, CultureInfo.InvariantCulture));
}

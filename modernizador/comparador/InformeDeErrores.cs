using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Unicode;

namespace Modernizador.Comparador;

/// <summary>Lo que muestra la página de cada error preparado.</summary>
internal sealed record ResumenDeError(string Id, int CuotasDistintas, decimal CambioEnElTotal, IReadOnlyList<string> Elegidos, int AlAzar);

internal sealed record ResumenDeErrores(int Elegidos, int AlAzar, IReadOnlyList<ResumenDeError> Errores)
{
    private static readonly JsonSerializerOptions Formato = new()
    {
        WriteIndented = true,
        NewLine = "\n",
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.Create(UnicodeRanges.All),
    };

    public static ResumenDeErrores Leer(string ruta) => JsonSerializer.Deserialize<ResumenDeErrores>(File.ReadAllText(ruta), Formato)!;

    public void Guardar(string ruta) => File.WriteAllText(ruta, JsonSerializer.Serialize(this, Formato) + "\n");
}

/// <summary>Prueba el comparador con los errores preparados y deja el resultado en Markdown.</summary>
internal static class InformeDeErrores
{
    // La cuota fija antigua es lenta: con el módulo antiguo alterado basta una parte de los casos al azar.
    public const int AlAzar = 200;

    // Sus montos no tienen sentido (reglas R17 y R19) y taparían a los demás en las sumas.
    private static readonly string[] SinMontos = ["limite-cuota-fija", "invalidos"];

    private static readonly CultureInfo Chile = CrearCultura();

    public static (string Texto, ResumenDeErrores Resumen, IReadOnlyList<string> SinDetectar) Generar(IReadOnlyList<CasoGrabado> elegidos, IReadOnlyList<CasoGrabado> alAzar)
    {
        var muestra = alAzar.Take(AlAzar).ToList();
        var sinDetectar = new List<string>();
        var resumen = new List<ResumenDeError>();
        var tabla = new StringBuilder();
        var detalle = new StringBuilder();
        foreach (var error in ErroresPreparados.Lista)
        {
            var motor = new MotorOpenCbs(error.Alterar);
            var enElegidos = Revision.Revisar(motor, elegidos);
            var enMuestra = Revision.Revisar(motor, muestra);
            if (enElegidos.Count == 0)
                sinDetectar.Add(error.Nombre);

            var todos = enElegidos.Concat(enMuestra).ToList();
            var conMontos = todos.Where(caso => !SinMontos.Contains(caso.Caso.Grupo)).ToList();
            var datos = new ResumenDeError(error.Id, todos.Sum(caso => caso.CuotasDistintas), conMontos.Sum(caso => Math.Abs(caso.CambioEnElTotal)),
                [.. enElegidos.Select(caso => caso.Caso.Id)], enMuestra.Count);
            resumen.Add(datos);
            tabla.Append($"| {error.Nombre} | {enElegidos.Count} de {elegidos.Count} | {enMuestra.Count} de {muestra.Count} | ")
                .Append($"{Numero(datos.CuotasDistintas)} | {Numero(datos.CambioEnElTotal)} |\n");
            Detallar(detalle, error, enElegidos);
        }

        return ($"""
            # Errores preparados

            Archivo generado por `modernizador/comparador`: no lo edites a mano. Cada error cambia una sola pieza del
            motor antiguo y el comparador lo revisa contra lo que grabó el motor sin cambios. Si alguno pasa sin ser
            detectado, el programa falla. Todos los créditos son ficticios.

            | Error | Casos elegidos con diferencias | Casos al azar con diferencias | Cuotas distintas | Cambio en el total a pagar |
            | --- | --- | --- | --- | --- |
            {tabla}
            El cambio en el total suma lo que varía cada crédito, hacia arriba o hacia abajo. No incluye los grupos
            `limite-cuota-fija` e `invalidos`, donde el propio motor antiguo da montos sin sentido.
            {detalle}
            """.ReplaceLineEndings("\n").TrimEnd() + "\n", new(elegidos.Count, muestra.Count, resumen), sinDetectar);
    }

    private static void Detallar(StringBuilder detalle, ErrorPreparado error, IReadOnlyList<CasoRevisado> casos)
    {
        detalle.Append($"\n## {error.Nombre}\n\n{error.Descripcion}\n");
        if (casos.Count == 0)
        {
            detalle.Append("\n**No detectado.**\n");
            return;
        }
        detalle.Append("\nGrupos con diferencias: ")
            .AppendJoin(", ", casos.GroupBy(caso => caso.Caso.Grupo).Select(grupo => $"`{grupo.Key}` ({grupo.Count()})"))
            .Append(".\n");

        // El ejemplo más fácil de leer: pocas diferencias y, si se puede, con cambio en la plata.
        var ejemplo = casos.Where(caso => !SinMontos.Contains(caso.Caso.Grupo))
            .OrderByDescending(caso => caso.CambioEnElTotal != 0).ThenBy(caso => caso.Diferencias.Count).First();
        detalle.Append($"\nEjemplo, `{ejemplo.Caso.Id}`:\n\n| Cuota | Campo | Antiguo | Con el error |\n| --- | --- | --- | --- |\n");
        foreach (var diferencia in ejemplo.Diferencias.Take(6))
            detalle.Append($"| {diferencia.Cuota?.ToString(CultureInfo.InvariantCulture) ?? "—"} | {diferencia.Campo} | {diferencia.Esperado} | {diferencia.Obtenido} |\n");
        if (ejemplo.Diferencias.Count > 6)
            detalle.Append($"\nY {ejemplo.Diferencias.Count - 6} diferencias más en el mismo crédito.\n");
    }

    private static string Numero(decimal valor) => valor.ToString("#,0.##", Chile);

    // Puntos de miles y coma decimal sin depender de los idiomas instalados en el servidor.
    private static CultureInfo CrearCultura()
    {
        var cultura = (CultureInfo)CultureInfo.InvariantCulture.Clone();
        cultura.NumberFormat.NumberGroupSeparator = ".";
        cultura.NumberFormat.NumberDecimalSeparator = ",";
        return cultura;
    }
}

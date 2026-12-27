using System.Globalization;
using System.Text.Json;

namespace Modernizador.Comparador;

internal sealed record ArchivoDeCasos(IReadOnlyList<DateOnly> Feriados, IReadOnlyList<CasoGrabado> Casos)
{
    public static ArchivoDeCasos Leer(string ruta) => Interpretar(File.ReadAllText(ruta));

    public static ArchivoDeCasos Interpretar(string json)
    {
        using var documento = JsonDocument.Parse(json);
        var raiz = documento.RootElement;
        var casos = raiz.GetProperty("casos").EnumerateArray().Select(LeerCaso).ToList();
        if (casos.Count == 0)
            throw new InvalidDataException("El archivo no tiene casos.");
        if (casos.GroupBy(caso => caso.Id).FirstOrDefault(grupo => grupo.Count() > 1) is { } repetido)
            throw new InvalidDataException("Caso repetido: " + repetido.Key);
        return new(raiz.GetProperty("feriados").EnumerateArray().Select(Fecha).ToList(), casos);
    }

    private static CasoGrabado LeerCaso(JsonElement caso)
    {
        var id = Texto(caso, "id");
        var credito = new Credito(
            Texto(caso, "tipo"),
            caso.GetProperty("monto").GetDecimal(),
            caso.GetProperty("tasaAnual").GetDecimal(),
            caso.GetProperty("cuotas").GetInt32(),
            Fecha(caso.GetProperty("entrega")),
            Fecha(caso.GetProperty("primerVencimiento")),
            caso.GetProperty("meses").GetInt32(),
            caso.GetProperty("dias").GetInt32(),
            Texto(caso, "baseDias"),
            caso.GetProperty("gracia").GetInt32(),
            caso.GetProperty("interesEnGracia").GetBoolean(),
            caso.GetProperty("primerInteresReal").GetBoolean(),
            Texto(caso, "diaInhabil"),
            Texto(caso, "ajuste"),
            caso.GetProperty("decimales").GetBoolean());

        var tieneCuotas = caso.TryGetProperty("esperado", out var cuotas);
        var tieneRechazo = caso.TryGetProperty("rechazo", out var rechazo);
        if (tieneCuotas == tieneRechazo)
            throw new InvalidDataException(id + ": debe tener «esperado» o «rechazo», uno solo.");
        return new(id, Texto(caso, "grupo"), credito, tieneRechazo
            ? Resultado.Rechazado(rechazo.GetString()!)
            : new Resultado(cuotas.EnumerateArray().Select(LeerCuota).ToList()));
    }

    private static Cuota LeerCuota(JsonElement cuota) => new(
        cuota[0].GetInt32(), Fecha(cuota[1]), cuota[2].GetDecimal(), cuota[3].GetDecimal(), cuota[4].GetDecimal());

    private static string Texto(JsonElement elemento, string nombre) => elemento.GetProperty(nombre).GetString()!;

    private static DateOnly Fecha(JsonElement elemento) =>
        DateOnly.ParseExact(elemento.GetString()!, "yyyy-MM-dd", CultureInfo.InvariantCulture);
}

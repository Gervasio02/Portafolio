using System.Globalization;
using System.Text.Json;
using Modernizador.Cuotas;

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
        var credito = new Credito
        {
            Tipo = Opcion(caso, "tipo", ("interes-plano", TipoDeCredito.InteresPlano), ("capital-fijo", TipoDeCredito.CapitalFijo), ("cuota-fija", TipoDeCredito.CuotaFija)),
            Monto = caso.GetProperty("monto").GetDecimal(),
            TasaAnual = caso.GetProperty("tasaAnual").GetDecimal(),
            Cuotas = caso.GetProperty("cuotas").GetInt32(),
            Entrega = Fecha(caso.GetProperty("entrega")),
            PrimerVencimiento = Fecha(caso.GetProperty("primerVencimiento")),
            Meses = caso.GetProperty("meses").GetInt32(),
            Dias = caso.GetProperty("dias").GetInt32(),
            BaseDias = Opcion(caso, "baseDias", ("real-real", BaseDeDias.RealReal), ("real-360", BaseDeDias.Real360), ("30-real", BaseDeDias.TreintaReal), ("30-360", BaseDeDias.Treinta360)),
            Gracia = caso.GetProperty("gracia").GetInt32(),
            InteresEnGracia = caso.GetProperty("interesEnGracia").GetBoolean(),
            PrimerInteresReal = caso.GetProperty("primerInteresReal").GetBoolean(),
            DiaInhabil = Opcion(caso, "diaInhabil", ("no-mover", DiaInhabil.NoMover), ("adelantar", DiaInhabil.Adelantar), ("atrasar", DiaInhabil.Atrasar)),
            Ajuste = Opcion(caso, "ajuste", ("ultima", AjusteFinal.UltimaCuota), ("primera", AjusteFinal.PrimeraCuota), ("aproximado", AjusteFinal.Aproximado)),
            Decimales = caso.GetProperty("decimales").GetBoolean(),
        };

        var tieneCuotas = caso.TryGetProperty("esperado", out var cuotas);
        var tieneRechazo = caso.TryGetProperty("rechazo", out var rechazo);
        if (tieneCuotas == tieneRechazo)
            throw new InvalidDataException(id + ": debe tener «esperado» o «rechazo», uno solo.");
        return new(id, Texto(caso, "grupo"), credito, tieneRechazo
            ? Resultado.Rechazado(rechazo.GetString()!)
            : new Resultado([.. cuotas.EnumerateArray().Select(LeerCuota)]));
    }

    private static Cuota LeerCuota(JsonElement cuota) => new(
        cuota[0].GetInt32(), Fecha(cuota[1]), cuota[2].GetDecimal(), cuota[3].GetDecimal(), cuota[4].GetDecimal());

    private static T Opcion<T>(JsonElement caso, string campo, params (string Nombre, T Valor)[] opciones)
    {
        var texto = Texto(caso, campo);
        foreach (var (nombre, valor) in opciones)
            if (nombre == texto)
                return valor;
        throw new InvalidDataException($"Opción desconocida en «{campo}»: {texto}");
    }

    private static string Texto(JsonElement elemento, string nombre) => elemento.GetProperty(nombre).GetString()!;

    private static DateOnly Fecha(JsonElement elemento) =>
        DateOnly.ParseExact(elemento.GetString()!, "yyyy-MM-dd", CultureInfo.InvariantCulture);
}

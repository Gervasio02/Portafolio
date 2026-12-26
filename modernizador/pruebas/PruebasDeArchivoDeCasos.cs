using Modernizador.Comparador;
using Modernizador.Cuotas;

namespace Modernizador.Pruebas;

public class PruebasDeArchivoDeCasos
{
    private const string Entrada = """
        "grupo":"prueba","tipo":"cuota-fija","monto":1000.5,"tasaAnual":18.5,"cuotas":1,"entrega":"2026-01-15",
        "primerVencimiento":"2026-02-15","meses":1,"dias":0,"baseDias":"real-real","gracia":0,"interesEnGracia":false,
        "primerInteresReal":false,"diaInhabil":"no-mover","ajuste":"ultima","decimales":true
        """;

    [Fact]
    public void LeeEntradasCuotasYRechazos()
    {
        var archivo = Leer(Caso("a", "\"esperado\":[[1,\"2026-02-15\",1000.5,15.72,1000.5]]"), Caso("b", "\"rechazo\":\"ArgumentException\""));

        Assert.Equal([new DateOnly(2026, 5, 1)], archivo.Feriados);
        Assert.Equal(1000.5m, archivo.Casos[0].Credito.Monto);
        Assert.Equal(new Cuota(1, new(2026, 2, 15), 1000.5m, 15.72m, 1000.5m), Assert.Single(archivo.Casos[0].Esperado.Cuotas));
        Assert.Equal("ArgumentException", archivo.Casos[1].Esperado.Rechazo);
    }

    [Fact]
    public void RechazaArchivosQueNoSirvenParaProbar()
    {
        Assert.Throws<InvalidDataException>(() => Leer());
        Assert.Throws<InvalidDataException>(() => Leer(Caso("a", "\"rechazo\":\"X\""), Caso("a", "\"rechazo\":\"X\"")));
        Assert.Throws<InvalidDataException>(() => Leer(Caso("a", "\"otro\":1")));
        Assert.Throws<InvalidDataException>(() => Leer(Caso("a", "\"rechazo\":\"X\",\"esperado\":[]")));
    }

    private static ArchivoDeCasos Leer(params string[] casos) =>
        ArchivoDeCasos.Interpretar("{\"feriados\":[\"2026-05-01\"],\"casos\":[" + string.Join(",", casos) + "]}");

    private static string Caso(string id, string resultado) => "{\"id\":\"" + id + "\"," + Entrada + "," + resultado + "}";
}

using Modernizador.Comparador;
using Modernizador.Cuotas;

namespace Modernizador.Pruebas;

public class PruebasDeComparacion
{
    private static readonly Cuota Primera = new(1, new(2026, 1, 31), 500m, 20m, 1000m);
    private static readonly Cuota Segunda = new(2, new(2026, 2, 28), 500m, 10m, 500m);
    private static readonly Resultado Tabla = new([Primera, Segunda]);

    [Fact]
    public void DosTablasIgualesNoTienenDiferencias() =>
        Assert.Empty(Comparacion.Comparar(Tabla, new([Primera with { }, Segunda with { }])));

    [Fact]
    public void LosCerosSobrantesNoSonUnaDiferencia() =>
        Assert.Empty(Comparacion.Comparar(Tabla, new([Primera with { Capital = 500.0000m }, Segunda])));

    [Fact]
    public void DetectaCadaCampoPorSeparado()
    {
        Revisar("número", Segunda with { Numero = 3 });
        Revisar("vencimiento", Segunda with { Vencimiento = new(2026, 2, 27) });
        Revisar("capital", Segunda with { Capital = 500.0001m });
        Revisar("interés", Segunda with { Interes = 9.9999m });
        Revisar("saldo", Segunda with { Saldo = -500m });

        static void Revisar(string campo, Cuota cambiada)
        {
            var diferencia = Assert.Single(Comparacion.Comparar(Tabla, new([Primera, cambiada])));
            Assert.Equal((2, campo), (diferencia.Cuota, diferencia.Campo));
        }
    }

    [Fact]
    public void DetectaCuotasDeMasYDeMenos()
    {
        var solaPrimera = new Resultado([Primera]);
        Assert.Equal(new Diferencia(null, "cantidad de cuotas", "2", "1"), Assert.Single(Comparacion.Comparar(Tabla, solaPrimera)));
        Assert.Equal(new Diferencia(null, "cantidad de cuotas", "1", "2"), Assert.Single(Comparacion.Comparar(solaPrimera, Tabla)));
    }

    [Fact]
    public void DetectaQueUnoRechazaYElOtroCalcula()
    {
        var rechazo = Resultado.Rechazado("ArgumentException");
        Assert.Equal("resultado", Assert.Single(Comparacion.Comparar(Tabla, rechazo)).Campo);
        Assert.Equal("resultado", Assert.Single(Comparacion.Comparar(rechazo, Tabla)).Campo);
        // Una tabla vacía tampoco equivale a rechazar.
        Assert.Single(Comparacion.Comparar(rechazo, new([])));
    }

    [Fact]
    public void DosRechazosSonIgualesAunqueCambieElMotivo() =>
        Assert.Empty(Comparacion.Comparar(Resultado.Rechazado("OverflowException"), Resultado.Rechazado("El plazo no es válido")));
}

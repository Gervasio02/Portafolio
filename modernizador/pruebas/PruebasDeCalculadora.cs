using Modernizador.Comparador;
using Modernizador.Cuotas;

namespace Modernizador.Pruebas;

public class PruebasDeCalculadora
{
    private static readonly Calendario SinFeriados = new([]);

    private static readonly Credito Base = new()
    {
        Tipo = TipoDeCredito.CapitalFijo,
        Monto = 1000000m,
        TasaAnual = 24m,
        Cuotas = 6,
        Entrega = new(2026, 1, 15),
        PrimerVencimiento = new(2026, 2, 15),
    };

    [Theory]
    [InlineData(TipoDeCredito.InteresPlano)]
    [InlineData(TipoDeCredito.CapitalFijo)]
    [InlineData(TipoDeCredito.CuotaFija)]
    public void RechazaConUnMotivoClaro(TipoDeCredito tipo)
    {
        var credito = Base with { Tipo = tipo };
        Rechaza(credito with { Monto = 0m }, "monto");
        Rechaza(credito with { Monto = -1m }, "monto");
        Rechaza(credito with { TasaAnual = -0.01m }, "tasa");
        Rechaza(credito with { Cuotas = 0 }, "al menos una cuota");
        Rechaza(credito with { Gracia = -1 }, "gracia");
        Rechaza(credito with { Gracia = 6 }, "gracia");
        Rechaza(credito with { Meses = 0 }, "período");
        Rechaza(credito with { Meses = 2, Dias = -90 }, "período");
        Rechaza(credito with { PrimerVencimiento = new(2026, 1, 14) }, "antes de la entrega");
        Rechaza(credito with { Monto = decimal.MaxValue }, tipo == TipoDeCredito.CuotaFija ? "cuota fija" : "demasiado grandes");
        Rechaza(credito with { Entrega = new(9999, 10, 1), PrimerVencimiento = new(9999, 11, 1) }, "demasiado grandes");

        static void Rechaza(Credito credito, string parte)
        {
            var resultado = CalculadoraDeCuotas.Calcular(credito, SinFeriados);
            Assert.Contains(parte, resultado.Rechazo);
            Assert.Empty(resultado.Cuotas);
        }
    }

    /// <summary>Bordes que encontró el segundo revisor. Los resultados salen del motor antiguo, no están escritos aquí.</summary>
    [Fact]
    public void NoRechazaDeMasUnaCuotaFija()
    {
        var antiguo = new MotorOpenCbs();
        var cuotaFija = Base with { Tipo = TipoDeCredito.CuotaFija };
        var iguales = new[]
        {
            // Una sola cuota: el capital siempre es el monto.
            cuotaFija with { Monto = 5_000_000m, TasaAnual = 101.2m, Cuotas = 1, Meses = 0, Dias = 730, PrimerVencimiento = new(2028, 1, 15) },
            // Montos tan chicos que el redondeo pesa más que la cuota.
            cuotaFija with { Monto = 7m, TasaAnual = 3.5m, Cuotas = 89, Meses = 0, Dias = 7, PrimerVencimiento = new(2026, 1, 22), Decimales = true },
            // Tasas casi cero.
            cuotaFija with { TasaAnual = 2e-13m, Cuotas = 12 },
            cuotaFija with { TasaAnual = 1e-28m, Cuotas = 12 },
        };
        Assert.All(iguales, credito =>
        {
            var resultado = CalculadoraDeCuotas.Calcular(credito, SinFeriados);
            Assert.Null(resultado.Rechazo);
            Assert.Empty(Comparacion.Comparar(antiguo.Calcular(credito), resultado));
        });

        var casiCero = cuotaFija with { TasaAnual = 1e-20m };
        Assert.NotNull(antiguo.Calcular(casiCero).Rechazo);
        Assert.Contains("demasiado baja", CalculadoraDeCuotas.Calcular(casiCero, SinFeriados).Rechazo);
        Assert.Contains("cuota fija", CalculadoraDeCuotas.Calcular(cuotaFija with { TasaAnual = 368.6m, Cuotas = 12 }, SinFeriados).Rechazo);
    }

    [Fact]
    public void AceptaLosBordesValidos()
    {
        Acepta(Base with { TasaAnual = 0m });
        Acepta(Base with { Cuotas = 1 });
        Acepta(Base with { Gracia = 5 });
        Acepta(Base with { PrimerVencimiento = Base.Entrega });

        static void Acepta(Credito credito)
        {
            var resultado = CalculadoraDeCuotas.Calcular(credito, SinFeriados);
            Assert.Null(resultado.Rechazo);
            Assert.Equal(credito.Monto, resultado.Cuotas.Sum(cuota => cuota.Capital));
        }
    }

    [Fact]
    public void ElCalendarioEsUnaEntradaDelCalculo()
    {
        // El 15-04-2026 es miércoles.
        var credito = Base with { DiaInhabil = DiaInhabil.Atrasar };
        Assert.Equal(new(2026, 4, 15), CalculadoraDeCuotas.Calcular(credito, SinFeriados).Cuotas[2].Vencimiento);
        Assert.Equal(new(2026, 4, 16), CalculadoraDeCuotas.Calcular(credito, new([new(2026, 4, 15)])).Cuotas[2].Vencimiento);
    }

    // El motor antiguo mezclaba la duración de los períodos de dos créditos calculados a la vez (regla R22).
    [Fact]
    public void DosCalculosALaVezNoSeMezclan()
    {
        var creditos = Enumerable.Range(2, 40).Select(dias => Base with { Tipo = TipoDeCredito.CuotaFija, Meses = 0, Dias = dias }).ToList();
        var esperados = creditos.ConvertAll(credito => CalculadoraDeCuotas.Calcular(credito, SinFeriados));

        Parallel.For(0, 2000, i =>
        {
            var cual = i % creditos.Count;
            Assert.Empty(Comparacion.Comparar(esperados[cual], CalculadoraDeCuotas.Calcular(creditos[cual], SinFeriados)));
        });
    }
}

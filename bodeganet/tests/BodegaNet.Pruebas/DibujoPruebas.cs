using BodegaNet.Ayudas;

namespace BodegaNet.Pruebas;

public sealed class DibujoPruebas
{
    [Theory]
    [InlineData(0, 20, 0)]
    [InlineData(1, 1000, 1)]
    [InlineData(10, 20, 5)]
    [InlineData(14, 15, 9)]
    [InlineData(999, 1000, 9)]
    [InlineData(1000, 1000, 10)]
    [InlineData(0, 0, 10)]
    public void SiFaltaUnaUnidadSiempreQuedaUnHueco(long total, long minimo, int cajas) =>
        Assert.Equal(cajas, Dibujo.CajasDelTotal(total, minimo));

    [Fact]
    public void ConStockSiempreSeVeAlMenosUnaCajaYNuncaMasQueElTope()
    {
        Assert.Equal(1, Dibujo.CajasPara(1, 100_000, 20));
        Assert.Equal(20, Dibujo.CajasPara(int.MaxValue, 1, 20));
        Assert.Equal(0, Dibujo.CajasPara(0, 10, 20));
    }

    [Fact]
    public void Code39TieneTresElementosAnchosPorCaracterYNingunoSeRepite()
    {
        const string caracteres = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-";
        var patrones = caracteres.Select(c => Code39.Codificar(c.ToString())!.Skip(10).Take(9).ToList()).ToList();

        Assert.All(patrones, p => Assert.Equal(3, p.Count(e => e.Ancho == 2)));
        Assert.Equal(caracteres.Length, patrones.Select(p => string.Concat(p.Select(e => e.Ancho))).Distinct().Count());
    }

    [Fact]
    public void Code39EmpiezaYTerminaConAsterisco()
    {
        var modulos = Code39.Codificar("A")!;
        var asterisco = new[] { 1, 2, 1, 1, 2, 1, 2, 1, 1 };

        Assert.Equal(asterisco, modulos.Take(9).Select(m => m.Ancho));
        Assert.Equal(asterisco, modulos.TakeLast(9).Select(m => m.Ancho));
        Assert.Equal((3 * 9) + 2, modulos.Count);
    }

    [Theory]
    [InlineData("ñ-1")]
    [InlineData("A*B")]
    [InlineData("a_1")]
    public void UnCaracterQueLaPistolaNoLeeNoSeDibuja(string sku) => Assert.Null(Code39.Codificar(sku));
}

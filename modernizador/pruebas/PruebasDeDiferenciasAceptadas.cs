using Modernizador.Comparador;
using Modernizador.Cuotas;

namespace Modernizador.Pruebas;

public class PruebasDeDiferenciasAceptadas
{
    private static readonly DiferenciasAceptadas Aceptadas =
        DiferenciasAceptadas.Interpretar("""{"rechazos":{"Monto no válido.":["a"]}}""");

    [Fact]
    public void PermiteSoloElRechazoAprobado() =>
        Assert.Empty(Aceptadas.Problemas([Revisado("a", Resultado.Rechazado("Monto no válido."))]));

    [Fact]
    public void NoPermiteOtroMotivoNiOtroCasoNiOtroMonto()
    {
        Assert.Single(Aceptadas.Problemas([Revisado("a", Resultado.Rechazado("Otro motivo."))]));
        Assert.Single(Aceptadas.Problemas([Revisado("a", Tabla(2m))]));
        Assert.Contains(Aceptadas.Problemas([Revisado("b", Resultado.Rechazado("Monto no válido."))]), problema => problema.StartsWith("b: diferencia sin aprobar"));
    }

    [Fact]
    public void AvisaSiUnaAprobacionQuedoSinUso() =>
        Assert.Equal("a: está aceptado, pero ya no hay diferencia", Assert.Single(Aceptadas.Problemas([])));

    private static CasoRevisado Revisado(string id, Resultado obtenido) =>
        new(new(id, "prueba", null!, Tabla(1m)), obtenido, Comparacion.Comparar(Tabla(1m), obtenido));

    private static Resultado Tabla(decimal capital) => new([new(1, new(2026, 1, 31), capital, 0m, 1m)]);
}

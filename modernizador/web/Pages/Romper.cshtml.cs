using Microsoft.AspNetCore.Mvc.RazorPages;
using Modernizador.Comparador;
using Modernizador.Web.Datos;

namespace Modernizador.Web.Pages;

internal sealed class RomperModel(Motores motores, CasosDeLaPagina casos, Limites limites) : PageModel
{
    // El crédito donde cada error se entiende mejor.
    private static readonly Dictionary<string, string> CasoInicial = new()
    {
        ["redondeo-bancario"] = "redondeo/medio-peso/capital-fijo",
        ["sin-ajuste"] = "opciones/mensual/real-real/interes-plano",
        ["arrastre"] = "dias-inhabiles/feriado-viernes/adelantar/capital-fijo",
        ["fin-de-mes"] = "fechas/vence-31-enero/cuota-fija",
    };

    public CasosDeLaPagina Casos { get; } = casos;

    /// <summary>Null mientras no se elige un error.</summary>
    public ErrorPreparado? Error { get; private set; }

    public ResumenDeError? Resumen { get; private set; }

    public CasoGrabado? Caso { get; private set; }

    public Hojas? Hojas { get; private set; }

    /// <summary>Los créditos que fallan y que se pueden abrir aquí.</summary>
    public IReadOnlyList<CasoGrabado> Fallan { get; private set; } = [];

    public async Task OnGetAsync(string? error, string? caso, CancellationToken cancelacion)
    {
        Error = ErroresPreparados.Lista.FirstOrDefault(opcion => opcion.Id == error);
        if (Error == null)
            return;

        ViewData["Estado"] = Error.Id;
        Resumen = Casos.Errores.Errores.First(resumen => resumen.Id == Error.Id);
        Fallan = [.. Resumen.Elegidos.Select(id => Casos.Buscar(id)!).Where(grabado => grabado.Credito.Cuotas <= limites.Cuotas)];
        Caso = Fallan.FirstOrDefault(grabado => grabado.Id == caso) ?? Casos.Buscar(CasoInicial[Error.Id])!;
        try
        {
            Hojas = Hojas.Comparar("Antiguo", "Migración con el error",
                await motores.Antiguo(Caso.Credito, cancelacion), await motores.ConError(Error.Id, Caso.Credito, cancelacion));
        }
        catch (MotorOcupadoException)
        {
            Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        }
    }
}

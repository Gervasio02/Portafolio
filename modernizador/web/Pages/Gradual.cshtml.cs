using Microsoft.AspNetCore.Mvc.RazorPages;
using Modernizador.Comparador;
using Modernizador.Cuotas;
using Modernizador.Web.Datos;

namespace Modernizador.Web.Pages;

internal enum QuienResponde { Antiguo, Ambos, Nuevo }

/// <param name="Nuevo">Null si el nuevo no recibió el crédito.</param>
/// <param name="Aceptada">El nuevo lo rechaza y así se aprobó.</param>
internal sealed record Respuesta(Credito Credito, Resultado Antiguo, Resultado? Nuevo, int Diferencias, bool Aceptada)
{
    public bool Mala => Diferencias > 0 && !Aceptada;
}

internal sealed class GradualModel(Motores motores, CasosDeLaPagina casos) : PageModel
{
    public QuienResponde Quien { get; private set; }

    /// <summary>El error preparado que trae el módulo nuevo, si se eligió uno.</summary>
    public ErrorPreparado? Falla { get; private set; }

    /// <summary>Null si el motor antiguo está ocupado.</summary>
    public IReadOnlyList<Respuesta>? Respuestas { get; private set; }

    public async Task OnGetAsync(string? quien, string? falla, CancellationToken cancelacion)
    {
        Quien = quien switch { "ambos" => QuienResponde.Ambos, "nuevo" => QuienResponde.Nuevo, _ => QuienResponde.Antiguo };
        Falla = ErroresPreparados.Lista.FirstOrDefault(error => error.Id == falla);
        ViewData["Estado"] = Clave(Quien) + (Falla == null ? "" : "-con-falla");
        try
        {
            var respuestas = new List<Respuesta>();
            foreach (var caso in casos.EnGradual)
                respuestas.Add(await Responder(caso.Credito, cancelacion));
            Respuestas = respuestas;
        }
        catch (MotorOcupadoException)
        {
            Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        }
    }

    public static string Clave(QuienResponde quien) => quien.ToString().ToLowerInvariant();

    private async Task<Respuesta> Responder(Credito credito, CancellationToken cancelacion)
    {
        var antiguo = (await motores.Antiguo(credito, cancelacion)).Resultado;
        if (Quien == QuienResponde.Antiguo)
            return new(credito, antiguo, null, 0, false);

        // El rechazo aprobado es del módulo nuevo; el error preparado se arma sobre el antiguo y no lo trae.
        var sano = motores.Nuevo(credito).Resultado;
        var nuevo = Falla == null || sano.Rechazo != null ? sano : (await motores.ConError(Falla.Id, credito, cancelacion)).Resultado;
        return new(credito, antiguo, nuevo, Comparacion.Comparar(antiguo, nuevo).Count, antiguo.Rechazo == null && nuevo.Rechazo != null);
    }
}

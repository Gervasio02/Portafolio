using Modernizador.Comparador;

namespace Modernizador.Web.Datos;

/// <summary>Los casos grabados por el sistema antiguo y lo que detecta la comparación con cada error preparado.</summary>
internal sealed class CasosDeLaPagina
{
    private readonly Dictionary<string, CasoGrabado> _porId;

    public CasosDeLaPagina(string carpeta)
    {
        Elegidos = ArchivoDeCasos.Leer(Path.Combine(carpeta, "elegidos.json")).Casos;
        Errores = ResumenDeErrores.Leer(Path.Combine(carpeta, "errores.json"));
        Aceptadas = DiferenciasAceptadas.Leer(Path.Combine(carpeta, "diferencias-aceptadas.json")).Cantidad;
        _porId = Elegidos.ToDictionary(caso => caso.Id);
        EnGradual = [.. IdsEnGradual.Select(id => _porId[id])];
    }

    public IReadOnlyList<CasoGrabado> Elegidos { get; }

    public ResumenDeErrores Errores { get; }

    public int Aceptadas { get; }

    /// <summary>Los créditos que «llegan» en la lámina de cambio gradual.</summary>
    public IReadOnlyList<CasoGrabado> EnGradual { get; }

    public CasoGrabado? Buscar(string id) => _porId.GetValueOrDefault(id);

    public static string Grupo(string grupo) => grupo switch
    {
        "opciones" => "Opciones",
        "fechas" => "Fechas",
        "dias-inhabiles" => "Días inhábiles",
        "gracia" => "Gracia",
        "redondeo" => "Redondeo",
        "tasas" => "Tasas",
        "limite-cuota-fija" => "Límite de cuota fija",
        "invalidos" => "Datos sin sentido",
        _ => grupo,
    };

    // Al menos dos créditos caen con cada error preparado, y uno es un rechazo aprobado.
    private static readonly string[] IdsEnGradual =
    [
        "opciones/mensual/real-real/cuota-fija",
        "fechas/vence-31-enero/cuota-fija",
        "redondeo/medio-peso/capital-fijo",
        "dias-inhabiles/domingo/atrasar/capital-fijo",
        "gracia/dos-cuotas/cobra/interes-plano",
        "fechas/vence-31-agosto/capital-fijo",
        "tasas/anual-60/cuota-fija",
        "dias-inhabiles/feriado-viernes/adelantar/cuota-fija",
        "redondeo/medio-peso/interes-plano",
        "invalidos/monto-cero/cuota-fija",
    ];
}

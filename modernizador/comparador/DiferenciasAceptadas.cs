using System.Text.Json;

namespace Modernizador.Comparador;

/// <summary>
/// Diferencias que aprobó una persona. Solo pueden ser rechazos, y con el motivo exacto: un monto o una fecha
/// distinta nunca se acepta por esta vía.
/// </summary>
internal sealed class DiferenciasAceptadas(IReadOnlyDictionary<string, string> motivoPorCaso)
{
    public int Cantidad => motivoPorCaso.Count;

    public static DiferenciasAceptadas Leer(string ruta) => Interpretar(File.ReadAllText(ruta));

    public static DiferenciasAceptadas Interpretar(string json)
    {
        using var documento = JsonDocument.Parse(json);
        return new(documento.RootElement.GetProperty("rechazos").EnumerateObject()
            .SelectMany(motivo => motivo.Value.EnumerateArray().Select(id => (Id: id.GetString()!, Motivo: motivo.Name)))
            .ToDictionary(par => par.Id, par => par.Motivo));
    }

    /// <summary>
    /// Devuelve los problemas: diferencias sin aprobar y aprobaciones que ya no corresponden a ninguna diferencia.
    /// </summary>
    public IReadOnlyList<string> Problemas(IReadOnlyList<CasoRevisado> distintos)
    {
        var problemas = new List<string>();
        foreach (var caso in distintos)
        {
            var id = caso.Caso.Id;
            if (!motivoPorCaso.TryGetValue(id, out var motivo) || caso.Obtenido.Rechazo != motivo)
            {
                var primera = caso.Diferencias[0];
                problemas.Add($"{id}: diferencia sin aprobar, {primera.Campo}{(primera.Cuota is { } numero ? " de la cuota " + numero : "")}: antiguo {primera.Esperado}, nuevo {primera.Obtenido}");
            }
        }
        problemas.AddRange(motivoPorCaso.Keys.Except(distintos.Select(caso => caso.Caso.Id))
            .Select(id => id + ": está aceptado, pero ya no hay diferencia"));
        return problemas;
    }
}

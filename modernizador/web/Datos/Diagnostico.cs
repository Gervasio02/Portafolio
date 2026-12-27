using System.Text.RegularExpressions;

namespace Modernizador.Web.Datos;

/// <param name="Evidencia">El caso ejecutado y las citas al código, ya en HTML.</param>
internal sealed record Regla(string Id, string Que, string Propuesta, string Evidencia);

internal sealed record GrupoDeReglas(string Nombre, IReadOnlyList<Regla> Reglas);

/// <summary>El diagnóstico de docs/modernizador, para mostrarlo sin copiarlo a mano.</summary>
internal sealed partial class Diagnostico
{
    public required IReadOnlyList<GrupoDeReglas> Grupos { get; init; }

    /// <summary>Riesgo, por qué importa y qué se hace.</summary>
    public required IReadOnlyList<string[]> Riesgos { get; init; }

    /// <summary>Letra, pregunta y recomendación.</summary>
    public required IReadOnlyList<string[]> Decisiones { get; init; }

    public int CantidadDeReglas => Grupos.Sum(grupo => grupo.Reglas.Count);

    public static Diagnostico Leer(string carpeta)
    {
        var texto = File.ReadAllText(Path.Combine(carpeta, "diagnostico.md")).ReplaceLineEndings("\n");
        var evidencia = TituloDeRegla().Split(File.ReadAllText(Path.Combine(carpeta, "evidencia.md")).ReplaceLineEndings("\n"))
            .Skip(1).Chunk(2).ToDictionary(par => par[0], par => par[1]);

        var grupos = Seccion(texto, "Reglas").Split("\n### ").Skip(1).Select(grupo => new GrupoDeReglas(
            grupo[..grupo.IndexOf('\n')],
            [.. Markdown.Filas(grupo).Select(fila =>
            {
                var id = fila[0][1..4];
                return new Regla(id, Markdown.EnLinea(fila[1]), Markdown.EnLinea(fila[2]), Markdown.Bloques(evidencia[id]));
            })])).ToList();

        return new()
        {
            Grupos = grupos,
            Riesgos = [.. Markdown.Filas(Seccion(texto, "Riesgos").Split("\n\n").First(bloque => bloque.TrimStart().StartsWith('|')).TrimStart()).Select(EnHtml)],
            Decisiones = [.. Markdown.Filas(Seccion(texto, "Decisiones para Gervasio")).Select(EnHtml)],
        };
    }

    private static string[] EnHtml(string[] fila) => [.. fila.Select(Markdown.EnLinea)];

    private static string Seccion(string texto, string titulo)
    {
        var inicio = texto.IndexOf("\n## " + titulo + "\n", StringComparison.Ordinal);
        if (inicio < 0)
            throw new InvalidDataException("Falta la sección «" + titulo + "» en diagnostico.md.");
        inicio += titulo.Length + 5;
        var fin = texto.IndexOf("\n## ", inicio, StringComparison.Ordinal);
        return fin < 0 ? texto[inicio..] : texto[inicio..fin];
    }

    [GeneratedRegex(@"^## (R\d\d)\. .*$", RegexOptions.Multiline)]
    private static partial Regex TituloDeRegla();
}

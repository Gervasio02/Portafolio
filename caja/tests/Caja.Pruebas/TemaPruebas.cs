using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Caja.Datos;

namespace Caja.Pruebas;

/// <summary>La paleta cumple contraste WCAG AA. Lee los colores del mismo diccionario que usa la app.</summary>
public sealed class TemaPruebas
{
    private static readonly Dictionary<string, string> Colores = Leer();

    [Theory]
    [InlineData("Texto", "Superficie", 4.5)]
    [InlineData("Texto", "Fondo", 4.5)]
    [InlineData("Texto", "AzulSuave", 4.5)]
    [InlineData("Texto", "AmbarSuave", 4.5)]
    [InlineData("TextoSuave", "Superficie", 4.5)]
    [InlineData("TextoSuave", "Fondo", 4.5)]
    [InlineData("TextoSuave", "AzulSuave", 4.5)]
    [InlineData("AmbarTexto", "AmbarSuave", 4.5)]
    [InlineData("AmbarTexto", "Ambar", 4.5)]
    [InlineData("AzulHondo", "Ambar", 4.5)]
    [InlineData("Ambar", "AzulHondo", 4.5)]
    [InlineData("Superficie", "Azul", 4.5)]
    [InlineData("Superficie", "AzulHondo", 4.5)]
    [InlineData("AzulClaro", "AzulHondo", 4.5)]
    [InlineData("Texto", "AlPasar", 4.5)]
    [InlineData("Superficie", "Verde", 4.5)]
    [InlineData("Superficie", "VerdeHondo", 4.5)]
    [InlineData("Superficie", "Rojo", 4.5)]
    [InlineData("Azul", "Fondo", 4.5)]
    [InlineData("Azul", "AzulSuave", 4.5)]
    [InlineData("Rojo", "Superficie", 4.5)]
    [InlineData("Rojo", "RojoSuave", 4.5)]
    [InlineData("Rojo", "AzulSuave", 4.5)]
    [InlineData("Verde", "VerdeSuave", 4.5)]
    [InlineData("BordeControl", "Superficie", 3)] // borde de campos y botones
    [InlineData("BordeControl", "Fondo", 3)]
    public void Los_pares_de_la_paleta_se_leen(string texto, string fondo, double minimo) =>
        Assert.True(Contraste(Colores[texto], Colores[fondo]) >= minimo, $"{texto} sobre {fondo}: {Contraste(Colores[texto], Colores[fondo]):0.00}");

    [Fact]
    public void El_precio_blanco_se_lee_sobre_todos_los_colores_de_categoria() =>
        Assert.All(ServicioCatalogo.Colores, c => Assert.True(Contraste("#FFFFFF", c) >= 4.5, $"{c}: {Contraste("#FFFFFF", c):0.00}"));

    [Fact]
    public void Las_pantallas_no_inventan_colores() =>
        Assert.All(Directory.GetFiles(Interfaz(), "*.xaml", SearchOption.AllDirectories).Where(a => !a.EndsWith("Tema.xaml") && !a.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")),
            a => Assert.DoesNotMatch("\"#[0-9A-Fa-f]{3,8}\"", File.ReadAllText(a)));

    /// <summary>Un recurso que falta no se nota al compilar: la pantalla queda en blanco recién al abrirla.</summary>
    [Fact]
    public void Cada_pantalla_encuentra_los_recursos_que_usa()
    {
        string Texto(string archivo) => File.ReadAllText(Path.Combine(Interfaz(), archivo));
        var orden = Regex.Matches(Texto("App.xaml"), "Source=\"([^\"]+)\"").Select(m => m.Groups[1].Value).ToList();
        Assert.NotEmpty(orden);
        var definidos = new HashSet<string>();
        var faltan = new List<string>();
        foreach (var archivo in orden.Append("Ventana.xaml"))
        {
            var texto = Texto(archivo);
            definidos.UnionWith(Regex.Matches(texto, "x:Key=\"(\\w+)\"").Select(m => m.Groups[1].Value));
            faltan.AddRange(Regex.Matches(texto, @"\{StaticResource (\w+)\}").Select(m => m.Groups[1].Value).Where(k => !definidos.Contains(k)).Select(k => $"{archivo}: {k}"));
        }
        Assert.Empty(faltan);
    }

    private static string Interfaz([CallerFilePath] string aqui = "") => Path.Combine(Path.GetDirectoryName(aqui)!, "..", "..", "src", "Caja.Escritorio");

    private static double Contraste(string a, string b)
    {
        var (x, y) = (Luz(a), Luz(b));
        return (Math.Max(x, y) + 0.05) / (Math.Min(x, y) + 0.05);
    }

    private static double Luz(string hex)
    {
        double Canal(int i)
        {
            var v = int.Parse(hex.AsSpan(i, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture) / 255.0;
            return v <= 0.04045 ? v / 12.92 : Math.Pow((v + 0.055) / 1.055, 2.4);
        }
        return 0.2126 * Canal(1) + 0.7152 * Canal(3) + 0.0722 * Canal(5);
    }

    private static Dictionary<string, string> Leer()
    {
        var tema = Path.Combine(Interfaz(), "Recursos", "Tema.xaml");
        return Regex.Matches(File.ReadAllText(tema), "<Color x:Key=\"Color(\\w+)\">(#[0-9A-F]{6})</Color>").ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value);
    }
}

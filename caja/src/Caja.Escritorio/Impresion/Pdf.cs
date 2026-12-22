using System.Globalization;
using System.IO;
using System.Text;
using Caja.Dominio;

namespace Caja.Escritorio.Impresion;

/// <summary>
/// PDF mínimo de una sola página del ancho del papel, con la letra Courier que trae todo lector de PDF.
/// Alcanza para una boleta y evita sumar una librería.
/// </summary>
public static class Pdf
{
    private const double Punto = 72 / 25.4;
    private const double Margen = 4 * Punto;

    static Pdf() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    public static void Guardar(string ruta, Documento doc) => File.WriteAllBytes(ruta, Crear(doc));

    public static byte[] Crear(Documento doc)
    {
        var ancho = (doc.Columnas == (int)AnchoPapel.Mm58 ? 58 : 80) * Punto;
        var letra = (ancho - 2 * Margen) / (doc.Columnas * 0.6); // en Courier cada letra mide 0,6 del cuerpo
        var alto = 2 * Margen + doc.Lineas.Sum(l => Alto(l, letra)) + letra;

        var texto = new StringBuilder("BT\n");
        var y = alto - Margen;
        foreach (var linea in doc.Lineas)
        {
            y -= Alto(linea, letra);
            if (linea.Texto.Length == 0) continue;
            var cuerpo = linea.Estilo == EstiloLinea.Grande ? letra * 2 : letra;
            texto.Append(CultureInfo.InvariantCulture, $"/{(linea.Estilo == EstiloLinea.Normal ? "F1" : "F2")} {cuerpo:0.###} Tf 1 0 0 1 {Margen:0.###} {y + cuerpo * 0.25:0.###} Tm ({Escapar(linea.Texto)}) Tj\n");
        }
        texto.Append("ET");

        var win = Encoding.GetEncoding(1252, new EncoderReplacementFallback("?"), DecoderFallback.ReplacementFallback);
        using var salida = new MemoryStream();
        var posiciones = new List<long>();
        void Escribir(string s) => salida.Write(win.GetBytes(s));
        void Objeto(string s) { posiciones.Add(salida.Position); Escribir($"{posiciones.Count} 0 obj\n{s}\nendobj\n"); }

        Escribir("%PDF-1.4\n");
        Objeto("<< /Type /Catalog /Pages 2 0 R /Lang (es-CL) >>");
        Objeto("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
        Objeto(string.Create(CultureInfo.InvariantCulture, $"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {ancho:0.##} {alto:0.##}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>"));
        var contenido = win.GetBytes(texto.ToString());
        Objeto($"<< /Length {contenido.Length} >>\nstream\n{texto}\nendstream");
        Objeto("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
        Objeto("<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>");
        Objeto($"<< /Title ({Escapar(doc.Titulo)}) /Creator (Caja) >>");
        var indice = salida.Position;
        Escribir($"xref\n0 {posiciones.Count + 1}\n0000000000 65535 f \n");
        foreach (var p in posiciones) Escribir($"{p:0000000000} 00000 n \n");
        Escribir($"trailer\n<< /Size {posiciones.Count + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n{indice}\n%%EOF\n");
        return salida.ToArray();
    }

    private static double Alto(LineaPapel l, double letra) => l.Estilo == EstiloLinea.Grande ? letra * 2.3 : letra * 1.25;

    private static string Escapar(string s) => s.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");
}

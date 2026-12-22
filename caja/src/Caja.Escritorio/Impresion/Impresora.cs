using System.Printing;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using Caja.Datos;
using Caja.Dominio;

namespace Caja.Escritorio.Impresion;

/// <summary>Imprime en cualquier impresora instalada en Windows, incluidas las térmicas de 58 y 80 mm.</summary>
public static class Impresora
{
    private const double Mm = 96 / 25.4;
    private static readonly Typeface Normal = new(new FontFamily("Consolas, Courier New"), FontStyles.Normal, FontWeights.Normal, FontStretches.Normal);
    private static readonly Typeface Negrita = new(new FontFamily("Consolas, Courier New"), FontStyles.Normal, FontWeights.Bold, FontStretches.Normal);

    public static IReadOnlyList<string> Instaladas()
    {
        try
        {
            using var servidor = new LocalPrintServer();
            return [.. servidor.GetPrintQueues([EnumeratedPrintQueueTypes.Local, EnumeratedPrintQueueTypes.Connections]).Select(q => q.FullName).Order()];
        }
        catch (PrintSystemException) { return []; }
    }

    /// <summary>Usa la impresora elegida en los ajustes; si no hay, pregunta con el cuadro de Windows.</summary>
    /// <returns>Falso si la persona canceló.</returns>
    public static bool Imprimir(Documento doc, ServicioAjustes ajustes)
    {
        var dialogo = new PrintDialog();
        if (ajustes.Obtener(ServicioAjustes.Impresora) is { Length: > 0 } nombre)
        {
            try
            {
                var cola = new PrintServer().GetPrintQueues([EnumeratedPrintQueueTypes.Local, EnumeratedPrintQueueTypes.Connections]).FirstOrDefault(q => q.FullName == nombre)
                    ?? throw new ReglaException($"No se encuentra la impresora «{nombre}». Revisa que esté encendida y conectada, o elige otra en Ajustes.");
                dialogo.PrintQueue = cola;
            }
            catch (PrintSystemException) { throw new ReglaException("Windows no pudo usar la impresora. Revisa que esté encendida y conectada."); }
        }
        else if (dialogo.ShowDialog() != true) return false;

        try
        {
            var hoja = Dibujar(doc);
            dialogo.PrintTicket.PageMediaSize = new PageMediaSize(hoja.Ancho, hoja.Alto);
            dialogo.PrintVisual(hoja.Visual, doc.Titulo);
            return true;
        }
        catch (PrintSystemException) { throw new ReglaException("No se pudo imprimir. Revisa que la impresora tenga papel y esté conectada. La venta ya quedó guardada."); }
    }

    /// <summary>La boleta dibujada a tamaño real, en una sola tira.</summary>
    public static (DrawingVisual Visual, double Ancho, double Alto) Dibujar(Documento doc)
    {
        var papel = (doc.Columnas == (int)AnchoPapel.Mm58 ? 58 : 80) * Mm;
        var util = (doc.Columnas == (int)AnchoPapel.Mm58 ? 48 : 72) * Mm;
        var izquierda = (papel - util) / 2;
        var letra = util / (doc.Columnas * 0.55);
        var visual = new DrawingVisual();
        double y = 2 * Mm;
        using (var dc = visual.RenderOpen())
        {
            var medida = Texto("0", Normal, letra).Width;
            letra *= util / (medida * doc.Columnas); // ajusta la letra para que las columnas llenen justo el papel
            foreach (var linea in doc.Lineas)
            {
                var cuerpo = linea.Estilo == EstiloLinea.Grande ? letra * 2 : letra;
                if (linea.Texto.Length > 0)
                    dc.DrawText(Texto(linea.Texto, linea.Estilo == EstiloLinea.Normal ? Normal : Negrita, cuerpo), new Point(izquierda, y));
                y += cuerpo * 1.2;
            }
        }
        return (visual, papel, y + 8 * Mm);

        static FormattedText Texto(string s, Typeface tipo, double cuerpo) =>
            new(s, System.Globalization.CultureInfo.InvariantCulture, FlowDirection.LeftToRight, tipo, cuerpo, Brushes.Black, 1);
    }

    public static bool ImprimirGuia(FlowDocument documento, string titulo)
    {
        var dialogo = new PrintDialog();
        if (dialogo.ShowDialog() != true) return false;
        documento.PageWidth = dialogo.PrintableAreaWidth;
        documento.PageHeight = dialogo.PrintableAreaHeight;
        documento.PagePadding = new Thickness(56);
        documento.ColumnWidth = double.PositiveInfinity;
        dialogo.PrintDocument(((IDocumentPaginatorSource)documento).DocumentPaginator, titulo);
        return true;
    }
}

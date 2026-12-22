using System.Windows;
using System.Windows.Documents;
using System.Windows.Media;
using Caja.Dominio;

namespace Caja.Escritorio.Impresion;

/// <summary>Guía de papel para quien capacita en el negocio.</summary>
public static class GuiaImpresa
{
    public static FlowDocument Crear(Negocio negocio)
    {
        var doc = new FlowDocument { FontFamily = new FontFamily("Segoe UI"), FontSize = 14, TextAlignment = TextAlignment.Left };
        doc.Blocks.Add(new Paragraph(new Run("Caja")) { FontFamily = new FontFamily("Bahnschrift"), FontSize = 30, Margin = new Thickness(0) });
        doc.Blocks.Add(new Paragraph(new Run($"Guía para {negocio.Nombre}")) { FontSize = 18, Margin = new Thickness(0, 0, 0, 14) });

        Parte("Al empezar el día", "Entra con tu nombre y tu PIN.", "Toca «Caja» y después «Abrir la caja».", "Cuenta el efectivo que hay para dar vuelto y escríbelo.");
        Parte("Vender", "Toca los productos, escribe su nombre o pasa el lector.", "Revisa el total en el cuadro azul.", "Toca «Cobrar» y elige cómo paga.",
            "En efectivo, toca el billete que te pasan: la app dice el vuelto.", "Con tarjeta, cobra primero en tu máquina. La app solo lo anota.");
        if (negocio.Tiene(Capacidades.PesoYMedida)) Parte("Vender por kilo o por metro", "Toca el producto y escribe el peso o la medida, con coma: 0,350.", "Si piden «dos mil pesos de…», elige «Por plata».");
        if (negocio.Tiene(Capacidades.Cotizaciones)) Parte("Cotizar", "Arma la venta y toca «Cotizar» en vez de «Cobrar».", "Cuando el cliente vuelva, búscala en «Cotizar» y toca «Pasar a venta».");
        if (negocio.Tiene(Capacidades.Pedidos)) Parte("Pedidos", "Cada venta sale con un número. Díselo al cliente.", "En «Pedidos» marca «Está listo» y después «Entregado».");
        Parte("Fiar", "Al cobrar elige «Fiado» y toca el cliente.", "Cuando pague, entra a «Fiado», toca su nombre y usa «Recibir abono».");
        Parte("Si te equivocas", "Antes de cobrar: quita el producto o cambia la cantidad.", "Después de cobrar: entra a «Boletas», elige la venta y toca «Anular» o «Devolver productos». Se necesita el PIN del dueño.");
        Parte("Al terminar el día", "Toca «Caja» y después «Cerrar la caja».", "Cuenta billetes y monedas. La app dice si sobra o falta.", "Al cerrar, la app respalda los datos sola.");
        Parte("Teclas útiles", "Ctrl y Enter juntos: cobrar.", "Ctrl y un número: 1 vender, 4 boletas, 5 fiado, 6 productos, 7 caja.", "Ctrl y H: ayuda. Escape: volver atrás en cualquier cuadro.");
        doc.Blocks.Add(new Paragraph(new Run("Las boletas de esta app son una simulación, sin validez tributaria. Si el negocio debe dar boleta, se emite aparte.")) { FontWeight = FontWeights.SemiBold, Margin = new Thickness(0, 14, 0, 0) });
        doc.Blocks.Add(new Paragraph(new Run("Quien ayuda si algo falla: ______________________________   Teléfono: __________________")) { Margin = new Thickness(0, 18, 0, 0) });
        return doc;

        void Parte(string titulo, params string[] pasos)
        {
            var parte = new Section { BreakPageBefore = false };
            parte.Blocks.Add(new Paragraph(new Run(titulo)) { FontFamily = new FontFamily("Bahnschrift"), FontSize = 18, Margin = new Thickness(0, 10, 0, 2), KeepWithNext = true });
            var lista = new List { MarkerStyle = TextMarkerStyle.Decimal, Margin = new Thickness(0), Padding = new Thickness(24, 0, 0, 0) };
            foreach (var p in pasos) lista.ListItems.Add(new ListItem(new Paragraph(new Run(p)) { Margin = new Thickness(0, 0, 0, 2) }));
            parte.Blocks.Add(lista);
            doc.Blocks.Add(parte);
        }
    }
}

namespace Caja.Dominio;

public enum Rubro { Almacen, Ferreteria, Pescaderia, ComidaRapida, Otro }

/// <summary>Partes de la app que se encienden o apagan. El rubro solo elige con cuáles se parte.</summary>
[Flags]
public enum Capacidades
{
    Ninguna = 0,
    CodigoBarras = 1,
    Vencimientos = 2,
    VariasCajas = 4,
    Cotizaciones = 8,
    PesoYMedida = 16,
    Merma = 32,
    Pedidos = 64,
    Agregados = 128,
    BotonesGrandes = 256,
    Medidas = 512,
}

public static class Rubros
{
    public static Capacidades Iniciales(Rubro rubro) => rubro switch
    {
        Rubro.Almacen => Capacidades.CodigoBarras | Capacidades.Vencimientos | Capacidades.VariasCajas
            | Capacidades.PesoYMedida | Capacidades.Merma,
        Rubro.Ferreteria => Capacidades.CodigoBarras | Capacidades.Cotizaciones | Capacidades.PesoYMedida
            | Capacidades.Medidas,
        Rubro.Pescaderia => Capacidades.PesoYMedida | Capacidades.Merma | Capacidades.Vencimientos,
        Rubro.ComidaRapida => Capacidades.Pedidos | Capacidades.Agregados | Capacidades.BotonesGrandes,
        _ => Capacidades.CodigoBarras | Capacidades.PesoYMedida,
    };

    public static string Nombre(Rubro rubro) => rubro switch
    {
        Rubro.Almacen => "Almacén o supermercado",
        Rubro.Ferreteria => "Ferretería",
        Rubro.Pescaderia => "Pescadería o alimentos frescos",
        Rubro.ComidaRapida => "Comida rápida",
        _ => "Otro negocio",
    };

    public static string Explicar(Rubro rubro) => rubro switch
    {
        Rubro.Almacen => "Código de barras, vencimientos y varias cajas",
        Rubro.Ferreteria => "Venta por metro o kilo, medidas y cotizaciones",
        Rubro.Pescaderia => "Precio por kilo, pesaje y merma",
        Rubro.ComidaRapida => "Botones grandes, agregados y número de pedido",
        _ => "Lo básico, y después lo ajustas a tu gusto",
    };

    public static (string Nombre, string Detalle) Describir(Capacidades c) => c switch
    {
        Capacidades.CodigoBarras => ("Lector de código de barras", "Muestra y busca el código de cada producto."),
        Capacidades.Vencimientos => ("Fechas de vencimiento", "Avisa qué productos están por vencer."),
        Capacidades.VariasCajas => ("Varias cajas", "Lleva más de una caja en este mismo computador."),
        Capacidades.Cotizaciones => ("Cotizaciones", "Guarda un presupuesto y después lo convierte en venta."),
        Capacidades.PesoYMedida => ("Venta por kilo, metro o litro", "Pide el peso o la medida al agregar el producto."),
        Capacidades.Merma => ("Merma", "Descuenta lo que se echó a perder, con su motivo."),
        Capacidades.Pedidos => ("Número de pedido", "Cada venta sale con número y pasa por preparación, listo y entregado."),
        Capacidades.Agregados => ("Agregados y combos", "Permite sumar extras y vender promociones de varios productos."),
        Capacidades.BotonesGrandes => ("Botones grandes con foto o color", "Muestra los productos como botones grandes."),
        Capacidades.Medidas => ("Medida del producto", "Agrega un campo de medida y busca por él."),
        _ => ("", ""),
    };
}

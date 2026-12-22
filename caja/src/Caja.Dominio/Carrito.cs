using System.Text.Json;
using System.Text.Json.Serialization;

namespace Caja.Dominio;

public enum TipoDescuento { Ninguno, Pesos, Porcentaje }

public readonly record struct Descuento(TipoDescuento Tipo, long Valor)
{
    public static readonly Descuento Ninguno = new(TipoDescuento.Ninguno, 0);

    public long Sobre(long monto) => Tipo switch
    {
        TipoDescuento.Pesos => Math.Clamp(Valor, 0, monto),
        TipoDescuento.Porcentaje => (monto * Math.Clamp(Valor, 0, 100) + 50) / 100,
        _ => 0,
    };
}

public sealed record AgregadoElegido(long? Id, string Nombre, long Precio);

public sealed class LineaCarrito
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public long? ProductoId { get; init; }
    public string Descripcion { get; set; } = "";
    public Unidad Unidad { get; init; }
    public long CantidadMil { get; set; } = Cantidades.Una;
    public long PrecioBase { get; set; }
    public List<AgregadoElegido> Agregados { get; init; } = [];
    public Descuento Descuento { get; set; } = Descuento.Ninguno;
    public string? Nota { get; set; }

    [JsonIgnore] public long PrecioUnitario => PrecioBase + Agregados.Sum(a => a.Precio);
    [JsonIgnore] public long Bruto => Cantidades.Importe(PrecioUnitario, CantidadMil);
    [JsonIgnore] public long MontoDescuento => Descuento.Sobre(Bruto);
    [JsonIgnore] public long Total => Bruto - MontoDescuento;

    /// <summary>Dos toques al mismo producto suman cantidad, salvo que uno tenga agregados, nota o descuento distintos.</summary>
    public bool SePuedeJuntarCon(LineaCarrito otra) =>
        ProductoId is not null && ProductoId == otra.ProductoId && Unidad == Unidad.Unidad
        && PrecioBase == otra.PrecioBase && Descuento == otra.Descuento && Nota == otra.Nota
        && Agregados.SequenceEqual(otra.Agregados);
}

public sealed class Carrito
{
    public const int MaximoLineas = 300;

    public List<LineaCarrito> Lineas { get; init; } = [];
    public Descuento Descuento { get; set; } = Descuento.Ninguno;

    [JsonIgnore] public bool Vacio => Lineas.Count == 0;
    [JsonIgnore] public long Subtotal => Lineas.Sum(l => l.Bruto);
    [JsonIgnore] public long DescuentoLineas => Lineas.Sum(l => l.MontoDescuento);
    [JsonIgnore] public long DescuentoGeneral => Descuento.Sobre(Lineas.Sum(l => l.Total));
    [JsonIgnore] public long DescuentoTotal => DescuentoLineas + DescuentoGeneral;
    [JsonIgnore] public long Total => Subtotal - DescuentoTotal;

    public LineaCarrito Agregar(LineaCarrito linea)
    {
        var igual = Lineas.FirstOrDefault(l => l.SePuedeJuntarCon(linea));
        if (igual is not null)
        {
            igual.CantidadMil += linea.CantidadMil;
            return igual;
        }
        if (Lineas.Count >= MaximoLineas)
            throw new ReglaException("Esta venta ya tiene demasiados productos. Cóbrala y sigue con otra.");
        Lineas.Add(linea);
        return linea;
    }

    /// <summary>
    /// Reparte el descuento general entre las líneas en proporción a su valor. La suma de las partes
    /// es exactamente el descuento: así una devolución parcial devuelve justo lo que se pagó.
    /// </summary>
    public IReadOnlyList<long> RepartirDescuentoGeneral() => Reparto.Proporcional(DescuentoGeneral, [.. Lineas.Select(l => l.Total)]);

    public string AJson() => JsonSerializer.Serialize(this);

    public static Carrito DesdeJson(string json) =>
        JsonSerializer.Deserialize<Carrito>(json) ?? throw new ReglaException("No se pudo leer la venta guardada.");
}

public static class Reparto
{
    /// <summary>Reparte un monto entero en proporción a los pesos, por el método del mayor resto.</summary>
    public static IReadOnlyList<long> Proporcional(long monto, IReadOnlyList<long> pesos)
    {
        var suma = pesos.Aggregate((Int128)0, (a, b) => a + b);
        if (suma == 0) return [.. pesos.Select(_ => 0L)];
        var partes = pesos.Select(p => (long)((Int128)monto * p / suma)).ToArray();
        var falta = monto - partes.Sum();
        foreach (var i in Enumerable.Range(0, pesos.Count)
                     .OrderByDescending(i => (Int128)monto * pesos[i] % suma)
                     .ThenByDescending(i => pesos[i])
                     .Take((int)falta))
            partes[i]++;
        return partes;
    }
}

namespace Caja.Dominio;

/// <summary>Lo pagado y lo ya devuelto por cada medio en una venta.</summary>
public sealed record SaldoMedio(MedioPago Medio, long Pagado, long Devuelto)
{
    public long Disponible => Pagado - Devuelto;
}

public static class Devolucion
{
    /// <summary>
    /// Cuánto vale devolver una parte de la línea. Se calcula sobre lo acumulado: devolver de a una
    /// unidad o todo junto suma exactamente lo mismo que se cobró.
    /// </summary>
    public static long Monto(long totalLinea, long cantidadMil, long yaDevueltaMil, long devolverMil)
    {
        if (devolverMil <= 0 || yaDevueltaMil + devolverMil > cantidadMil)
            throw new ReglaException("No se puede devolver más de lo que se vendió.");
        return Hasta(yaDevueltaMil + devolverMil) - Hasta(yaDevueltaMil);

        long Hasta(long mil) => (long)(((Int128)totalLinea * mil * 2 + cantidadMil) / ((Int128)cantidadMil * 2));
    }

    /// <summary>
    /// Primero se rebaja el fiado (no tiene sentido entregar dinero que todavía se debe), después el
    /// efectivo y al final tarjeta y transferencia. Al devolver todo, cada medio vuelve completo.
    /// </summary>
    public static IReadOnlyList<(MedioPago Medio, long Monto)> Repartir(
        long monto, IReadOnlyList<SaldoMedio> saldos, bool devuelveTodo)
    {
        if (devuelveTodo) return [.. saldos.Where(s => s.Disponible > 0).Select(s => (s.Medio, s.Disponible))];

        MedioPago[] orden = [MedioPago.Fiado, MedioPago.Efectivo, MedioPago.Tarjeta, MedioPago.Transferencia];
        var salida = new List<(MedioPago, long)>();
        foreach (var medio in orden)
        {
            var disponible = saldos.FirstOrDefault(s => s.Medio == medio)?.Disponible ?? 0;
            var parte = Math.Min(disponible, monto);
            if (parte <= 0) continue;
            monto -= parte;
            if (medio == MedioPago.Efectivo) parte = Math.Min(Redondeo.Efectivo(parte), disponible);
            if (parte > 0) salida.Add((medio, parte));
        }
        return salida;
    }
}

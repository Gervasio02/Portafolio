namespace Caja.Dominio;

public sealed record MovimientoDeuda(DateTime Fecha, long Monto);

public static class Fiado
{
    /// <summary>
    /// Fecha de la compra más antigua que sigue sin pagar. Los abonos cubren primero lo más viejo.
    /// Los movimientos positivos son compras fiadas y los negativos, abonos o devoluciones.
    /// </summary>
    public static DateTime? DeudaMasAntigua(IEnumerable<MovimientoDeuda> movimientos)
    {
        var lista = movimientos.OrderBy(m => m.Fecha).ToList();
        var abonado = -lista.Where(m => m.Monto < 0).Sum(m => m.Monto);
        foreach (var cargo in lista.Where(m => m.Monto > 0))
        {
            if (abonado < cargo.Monto) return cargo.Fecha;
            abonado -= cargo.Monto;
        }
        return null;
    }
}

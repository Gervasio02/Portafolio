namespace Caja.Dominio;

public enum MedioPago { Efectivo, Tarjeta, Transferencia, Fiado }

/// <summary>En efectivo, <paramref name="Monto"/> es lo que entrega el cliente; en los demás, lo que se registra.</summary>
public sealed record PagoIngresado(MedioPago Medio, long Monto);

public sealed record PagoCalculado(MedioPago Medio, long Monto, long Recibido, long Vuelto);

/// <param name="Ajuste">Diferencia por redondear el efectivo: negativo a favor del cliente.</param>
public sealed record ResultadoCobro(
    IReadOnlyList<PagoCalculado> Pagos, long Falta, long Ajuste, long EfectivoAPagar, long Vuelto)
{
    public bool Completo => Falta == 0;
}

public static class Medios
{
    public static string Nombre(MedioPago medio) => medio switch
    {
        MedioPago.Efectivo => "Efectivo",
        MedioPago.Tarjeta => "Tarjeta",
        MedioPago.Transferencia => "Transferencia",
        _ => "Fiado",
    };
}

public static class Cobro
{
    /// <summary>
    /// Reparte el total entre los medios. Lo que no es efectivo se cobra exacto; el resto se paga
    /// en efectivo y solo esa parte se redondea a la decena.
    /// </summary>
    public const long VueltoMaximo = 100_000;

    public static ResultadoCobro Calcular(long total, IReadOnlyList<PagoIngresado> ingresados)
    {
        if (ingresados.Any(p => p.Monto < 0 || p.Monto > Dinero.Maximo))
            throw new ReglaException("Revisa los montos del pago.");

        var otros = ingresados.Where(p => p.Medio != MedioPago.Efectivo && p.Monto > 0)
            .GroupBy(p => p.Medio)
            .Select(g => new PagoCalculado(g.Key, g.Sum(p => p.Monto), g.Sum(p => p.Monto), 0))
            .ToList();
        var resto = total - otros.Sum(p => p.Monto);
        if (resto < 0)
            throw new ReglaException("Lo pagado con tarjeta, transferencia o fiado es más que el total. Baja uno de los montos.");

        var hayEfectivo = ingresados.Any(p => p.Medio == MedioPago.Efectivo);
        if (!hayEfectivo) return new ResultadoCobro(otros, resto, 0, Redondeo.Efectivo(resto), 0);
        if (resto == 0 && total > 0)
            throw new ReglaException("Ya está todo pagado con los otros medios. Quita el efectivo.");

        var recibido = ingresados.Where(p => p.Medio == MedioPago.Efectivo).Sum(p => p.Monto);
        var aPagar = Redondeo.Efectivo(resto);
        if (recibido < aPagar) return new ResultadoCobro(otros, aPagar - recibido, 0, aPagar, 0);

        var vuelto = recibido - aPagar;
        // Con billetes de hasta $20.000 nadie recibe un vuelto así: es un cero de más o un código leído por el lector.
        if (vuelto > VueltoMaximo)
            throw new ReglaException($"El vuelto sería de {Dinero.Formato(vuelto)}. Revisa con cuánto paga.");
        return new ResultadoCobro(
            [.. otros, new PagoCalculado(MedioPago.Efectivo, aPagar, recibido, vuelto)],
            0, aPagar - resto, aPagar, vuelto);
    }

    /// <summary>Billetes con los que el cliente probablemente paga, para ofrecerlos como botones.</summary>
    public static IReadOnlyList<long> BilletesSugeridos(long aPagar)
    {
        long[] billetes = [1000, 2000, 5000, 10000, 20000];
        var opciones = billetes.Select(b => (aPagar + b - 1) / b * b).Where(m => m > aPagar);
        return [.. opciones.Distinct().Order().Take(4)];
    }
}

using static Modernizador.Cuotas.Dinero;

namespace Modernizador.Cuotas;

/// <summary>Recibe un crédito y devuelve su tabla de pagos. No guarda nada entre un cálculo y otro.</summary>
public static class CalculadoraDeCuotas
{
    private const string SinCuotaFija = "Con esta tasa y este plazo, el cálculo no llega a una cuota fija que pague el crédito.";

    public static Resultado Calcular(Credito credito, Calendario calendario)
    {
        if (Validacion.Motivo(credito) is { } motivo)
            return Resultado.Rechazado(motivo);
        try
        {
            // El sistema antiguo guarda la tasa como fracción y la vuelve a porcentaje: se pierden los decimales del 27 en adelante.
            return Construir(credito with { TasaAnual = credito.TasaAnual / 100 * 100 }, calendario);
        }
        catch (DivideByZeroException)
        {
            // Una tasa casi cero desaparece al sumarle 1 en la fórmula. El sistema antiguo también se caía.
            return Resultado.Rechazado("La tasa es demasiado baja para calcular una cuota fija. Con tasa cero sí se puede.");
        }
        catch (OverflowException) when (credito.Tipo == TipoDeCredito.CuotaFija)
        {
            return Resultado.Rechazado(SinCuotaFija);
        }
        catch (Exception error) when (error is OverflowException or ArgumentOutOfRangeException)
        {
            return Resultado.Rechazado("Los montos o las fechas de este crédito son demasiado grandes para calcularlo.");
        }
    }

    private static Resultado Construir(Credito credito, Calendario calendario)
    {
        var periodo = new Periodo(credito);
        var interes = new Interes(credito, periodo, calendario);
        var vencimientos = new List<DateOnly> { credito.PrimerVencimiento };
        while (vencimientos.Count < credito.Cuotas)
            vencimientos.Add(periodo.Siguiente(vencimientos[^1]));
        // Los días inhábiles se mueven al final y no arrastran a las cuotas siguientes (regla R03).
        var movidos = vencimientos.ConvertAll(fecha => calendario.Mover(fecha, credito.DiaInhabil));

        var monto = A4(credito.Monto);
        var pagoFijo = 0m;
        var calza = true;
        if (credito.Tipo == TipoDeCredito.CuotaFija)
        {
            (var cuota, calza) = BusquedaDeCuotaFija.Buscar(credito, periodo, interes, movidos);
            pagoFijo = Redondear(cuota, credito.Decimales);
        }
        var capitalFijo = Redondear(monto / (credito.Cuotas - credito.Gracia), credito.Decimales);

        var capitales = new decimal[credito.Cuotas];
        var intereses = new decimal[credito.Cuotas];
        var saldos = new decimal[credito.Cuotas];
        var saldo = monto;
        for (var i = 0; i < credito.Cuotas; i++)
        {
            saldos[i] = saldo;
            if (i >= credito.Gracia)
            {
                intereses[i] = interes.DeLaCuota(saldo, vencimientos[i]);
                capitales[i] = credito.Tipo == TipoDeCredito.CuotaFija ? pagoFijo - intereses[i] : capitalFijo;
            }
            else if (credito.InteresEnGracia)
            {
                // Si no se cobra, el interés de la gracia se pierde: no se suma después (regla R10).
                intereses[i] = interes.DeLaCuota(saldo, vencimientos[i]);
            }
            saldo -= capitales[i];
        }

        // Si la búsqueda no calza, la tabla puede servir igual: con montos muy chicos es solo redondeo. No tiene sentido
        // cuando al final habría que devolver más de una cuota o pagar más que el crédito entero (decisión D).
        var final = capitales[^1] + monto - capitales.Sum();
        if (!calza && (final < -Math.Abs(pagoFijo) || final > monto))
            return Resultado.Rechazado(SinCuotaFija);

        Ajustar(credito, monto, capitales, saldos);
        if (credito.Gracia == 0 && credito.InteresEnGracia)
            intereses[0] = interes.DeLaPrimeraPorDias(monto);

        return new([.. movidos.Select((fecha, i) => new Cuota(i + 1, fecha, capitales[i], intereses[i], saldos[i]))]);
    }

    /// <summary>
    /// La diferencia por redondeo va entera a una cuota y puede dejarla negativa (regla R14). En la primera, corrige
    /// los saldos que siguen, pero no sus intereses (regla R15).
    /// </summary>
    private static void Ajustar(Credito credito, decimal monto, decimal[] capitales, decimal[] saldos)
    {
        var diferencia = monto - capitales.Sum();
        if (credito.Ajuste != AjusteFinal.PrimeraCuota)
        {
            capitales[^1] += diferencia;
            return;
        }
        capitales[credito.Gracia] += diferencia;
        for (var i = credito.Gracia + 1; i < capitales.Length; i++)
            saldos[i] = saldos[i - 1] - capitales[i - 1];
    }
}

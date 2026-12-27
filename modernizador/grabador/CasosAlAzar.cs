using System;
using System.Collections.Generic;
using OpenCBS.Enums;

namespace Modernizador.Grabador
{
    /// <summary>
    /// Créditos al azar con semilla fija. El generador es propio (xorshift64*) para que la lista no
    /// dependa de la versión de .NET.
    /// </summary>
    internal sealed class CasosAlAzar
    {
        public const int Cantidad = 2000;
        public const ulong Semilla = 20261226;

        private ulong _estado;

        public static List<Caso> Lista(ulong semilla = Semilla)
        {
            var azar = new CasosAlAzar { _estado = semilla };
            var casos = new List<Caso>();
            for (var i = 1; i <= Cantidad; i++)
                casos.Add(azar.Siguiente(i));
            return casos;
        }

        private Caso Siguiente(int numero)
        {
            var caso = new Caso
            {
                Id = "azar/" + numero.ToString("0000"),
                Grupo = "azar",
                Tipo = Uno(OLoanTypes.Flat, OLoanTypes.DecliningFixedPrincipal, OLoanTypes.DecliningFixedInstallments),
                BaseDias = Uno(OInterestScheme.ActualActual, OInterestScheme.Actual360, OInterestScheme.ThirtyActual, OInterestScheme.Thirty360),
                Ajuste = Uno(ORoundingType.Begin, ORoundingType.End, ORoundingType.End),
                Decimales = Entre(1, 100) <= 30,
                DiaInhabil = Uno(DiaInhabil.NoMover, DiaInhabil.Antes, DiaInhabil.Despues),
                InteresEnGracia = Entre(1, 100) <= 50,
                PrimerInteresReal = Entre(1, 100) <= 50,
                TasaAnual = Entre(1, 100) <= 5 ? 0m : Entre(1, 240) / 4m,
                Inicio = new DateTime(2025, 1, 1).AddDays(Entre(0, 5 * 365)),
            };
            caso.Monto = Entre(10000, 20000000);
            if (caso.Decimales)
                caso.Monto += Entre(0, 99) / 100m;

            var periodo = Entre(1, 100);
            if (periodo <= 65)
                caso.Meses = 1;
            else if (periodo <= 75)
                caso.Dias = 1;
            else if (periodo <= 90)
                caso.Dias = Uno(7, 14, 15, 28, 30, 45);
            else
                caso.Meses = Uno(2, 3, 6);

            // Hasta 24 cuotas y dos años: más allá, la cuota fija antigua es lenta y puede descontrolarse
            // (regla R17). Esos casos se eligen a mano.
            var diasDelPeriodo = caso.Meses * 30 + caso.Dias;
            caso.Cuotas = Entre(1, Math.Min(24, 720 / diasDelPeriodo));
            if (caso.Cuotas > 1 && Entre(1, 100) <= 30)
                caso.Gracia = Entre(1, Math.Min(6, caso.Cuotas));

            // Dos de cada tres primeras cuotas caen un período después de la entrega.
            caso.PrimerVencimiento = caso.Inicio.AddMonths(caso.Meses).AddDays(caso.Dias);
            if (Entre(1, 3) == 1)
                caso.PrimerVencimiento = caso.Inicio.AddDays(Entre(1, 60));
            return caso;
        }

        private T Uno<T>(params T[] opciones)
        {
            return opciones[Entre(0, opciones.Length - 1)];
        }

        private int Entre(int minimo, int maximo)
        {
            unchecked
            {
                _estado ^= _estado >> 12;
                _estado ^= _estado << 25;
                _estado ^= _estado >> 27;
                return minimo + (int)((_estado * 2685821657736338717UL >> 33) % (ulong)(maximo - minimo + 1));
            }
        }
    }
}

#nullable disable
using System;
using System.Collections.Generic;
using System.Linq;
using OpenCBS.Enums;

namespace Modernizador.Grabador
{
    internal enum DiaInhabil { NoMover, Antes, Despues }

    internal sealed class Caso
    {
        public string Id;
        public string Grupo = "";
        public decimal Monto;
        public decimal TasaAnual;
        public int Cuotas;
        public int Gracia;
        public bool InteresEnGracia;
        public DateTime Inicio;
        public DateTime PrimerVencimiento;
        public OLoanTypes Tipo;
        public OInterestScheme BaseDias;
        public ORoundingType Ajuste;
        public bool Decimales;
        public DiaInhabil DiaInhabil;
        public bool PrimerInteresReal;
        public int Meses;
        public int Dias;
    }

    /// <summary>
    /// Malla de la prueba de factibilidad: combina todas las opciones del módulo sobre
    /// cuatro créditos. No reemplaza a <see cref="CasosElegidos"/>.
    /// </summary>
    internal static class Malla
    {
        public static IEnumerable<Caso> Casos()
        {
            var creditos = new[]
            {
                // Fin de mes en año no bisiesto, con montos que no dividen exacto.
                new Caso { Id = "finmes", Monto = 1000000m, TasaAnual = 24m, Cuotas = 7, Inicio = Dia(2025, 12, 31), PrimerVencimiento = Dia(2026, 1, 31) },
                // Primera cuota corrida: el primer período no dura lo mismo que los demás.
                new Caso { Id = "corrido", Monto = 1234567.89m, TasaAnual = 18.5m, Cuotas = 12, Inicio = Dia(2026, 3, 3), PrimerVencimiento = Dia(2026, 4, 18) },
                // Cruza un 29 de febrero.
                new Caso { Id = "bisiesto", Monto = 350001m, TasaAnual = 36m, Cuotas = 9, Inicio = Dia(2027, 10, 29), PrimerVencimiento = Dia(2027, 11, 29) },
                // Sin interés.
                new Caso { Id = "tasacero", Monto = 100000m, TasaAnual = 0m, Cuotas = 3, Inicio = Dia(2026, 8, 18), PrimerVencimiento = Dia(2026, 9, 18) },
            };
            var periodos = new[] { new[] { 1, 0 }, new[] { 0, 1 }, new[] { 0, 14 } };

            return
                from credito in creditos
                from tipo in new[] { OLoanTypes.Flat, OLoanTypes.DecliningFixedPrincipal, OLoanTypes.DecliningFixedInstallments }
                from baseDias in (OInterestScheme[])Enum.GetValues(typeof(OInterestScheme))
                from periodo in periodos
                from ajuste in new[] { ORoundingType.Begin, ORoundingType.End }
                from decimales in new[] { false, true }
                from diaInhabil in (DiaInhabil[])Enum.GetValues(typeof(DiaInhabil))
                from gracia in new[] { 0, 2, credito.Cuotas }
                from interesEnGracia in new[] { false, true }
                from primerInteresReal in new[] { false, true }
                select new Caso
                {
                    Id = string.Join("|", credito.Id, tipo, baseDias, periodo[0] + "m" + periodo[1] + "d", ajuste,
                        decimales ? "decimales" : "enteros", diaInhabil, "gracia" + gracia,
                        interesEnGracia ? "cobra" : "nocobra", primerInteresReal ? "real" : "normal"),
                    Monto = credito.Monto,
                    TasaAnual = credito.TasaAnual,
                    Cuotas = credito.Cuotas,
                    Inicio = credito.Inicio,
                    PrimerVencimiento = credito.PrimerVencimiento,
                    Tipo = tipo,
                    BaseDias = baseDias,
                    Meses = periodo[0],
                    Dias = periodo[1],
                    Ajuste = ajuste,
                    Decimales = decimales,
                    DiaInhabil = diaInhabil,
                    Gracia = gracia,
                    InteresEnGracia = interesEnGracia,
                    PrimerInteresReal = primerInteresReal,
                };
        }

        private static DateTime Dia(int anio, int mes, int dia)
        {
            return new DateTime(anio, mes, dia);
        }
    }
}

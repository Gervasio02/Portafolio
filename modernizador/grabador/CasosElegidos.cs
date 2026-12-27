using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using OpenCBS.Enums;

namespace Modernizador.Grabador
{
    /// <summary>
    /// Casos escritos a mano: cubren las opciones del módulo y los bordes que mostró el diagnóstico.
    /// Aquí solo hay entradas; el resultado siempre lo calcula el motor antiguo.
    /// </summary>
    internal static class CasosElegidos
    {
        private static readonly OLoanTypes[] Tipos =
            { OLoanTypes.Flat, OLoanTypes.DecliningFixedPrincipal, OLoanTypes.DecliningFixedInstallments };

        private static readonly OInterestScheme[] Bases = (OInterestScheme[])Enum.GetValues(typeof(OInterestScheme));

        public static List<Caso> Lista()
        {
            return Opciones()
                .Concat(Fechas())
                .Concat(DiasInhabiles())
                .Concat(Gracia())
                .Concat(Redondeo())
                .Concat(Tasas())
                .Concat(CuotaFijaLimite())
                .Concat(Invalidos())
                .ToList();
        }

        // Tipo de crédito por base de días por periodicidad.
        private static IEnumerable<Caso> Opciones()
        {
            foreach (var tipo in Tipos)
                foreach (var baseDias in Bases)
                {
                    yield return Nuevo("opciones", "mensual", tipo, c => c.BaseDias = baseDias, Nombres.De(baseDias));
                    yield return Nuevo("opciones", "diaria", tipo, c => { c.BaseDias = baseDias; Periodo(c, 0, 1); }, Nombres.De(baseDias));
                    yield return Nuevo("opciones", "cada-14-dias", tipo, c => { c.BaseDias = baseDias; Periodo(c, 0, 14); }, Nombres.De(baseDias));
                }
        }

        private static IEnumerable<Caso> Fechas()
        {
            foreach (var tipo in Tipos)
            {
                yield return Nuevo("fechas", "vence-29-enero", tipo, c => Desde(c, Dia(2025, 12, 29), Dia(2026, 1, 29)));
                yield return Nuevo("fechas", "vence-30-enero", tipo, c => Desde(c, Dia(2025, 12, 30), Dia(2026, 1, 30)));
                yield return Nuevo("fechas", "vence-31-enero", tipo, c => Desde(c, Dia(2025, 12, 31), Dia(2026, 1, 31)));
                yield return Nuevo("fechas", "vence-31-enero-bisiesto", tipo, c => Desde(c, Dia(2027, 12, 31), Dia(2028, 1, 31)));
                yield return Nuevo("fechas", "vence-31-agosto", tipo, c => Desde(c, Dia(2026, 7, 31), Dia(2026, 8, 31)));
                yield return Nuevo("fechas", "vence-29-febrero", tipo, c => { Desde(c, Dia(2028, 1, 29), Dia(2028, 2, 29)); c.Cuotas = 13; });
                yield return Nuevo("fechas", "cruza-a-bisiesto", tipo, c => { Desde(c, Dia(2027, 10, 15), Dia(2027, 11, 15)); c.BaseDias = OInterestScheme.ActualActual; });
                yield return Nuevo("fechas", "sale-de-bisiesto", tipo, c => { Desde(c, Dia(2028, 10, 15), Dia(2028, 11, 15)); c.BaseDias = OInterestScheme.ActualActual; });
                yield return Nuevo("fechas", "trimestral", tipo, c => { Periodo(c, 3, 0); Desde(c, Dia(2026, 1, 15), Dia(2026, 4, 15)); });
                yield return Nuevo("fechas", "semestral", tipo, c => { Periodo(c, 6, 0); Desde(c, Dia(2026, 1, 15), Dia(2026, 7, 15)); c.Cuotas = 4; });
                yield return Nuevo("fechas", "mes-y-medio", tipo, c => { Periodo(c, 1, 15); Desde(c, Dia(2026, 1, 15), Dia(2026, 3, 1)); });
                yield return Nuevo("fechas", "primera-a-45-dias", tipo, c => Desde(c, Dia(2026, 1, 15), Dia(2026, 3, 1)));
                yield return Nuevo("fechas", "primera-a-10-dias", tipo, c => Desde(c, Dia(2026, 1, 15), Dia(2026, 1, 25)));
                yield return Nuevo("fechas", "primera-el-mismo-dia", tipo, c => Desde(c, Dia(2026, 1, 15), Dia(2026, 1, 15)));
            }
        }

        private static IEnumerable<Caso> DiasInhabiles()
        {
            foreach (var tipo in Tipos)
                foreach (var mover in new[] { DiaInhabil.Antes, DiaInhabil.Despues })
                {
                    var como = Nombres.De(mover);
                    yield return Nuevo("dias-inhabiles", "domingo", tipo, c => { Desde(c, Dia(2026, 2, 1), Dia(2026, 3, 1)); c.DiaInhabil = mover; }, como);
                    // El viernes 01-05-2026 es feriado y se junta con el fin de semana.
                    yield return Nuevo("dias-inhabiles", "feriado-viernes", tipo, c => { Desde(c, Dia(2026, 4, 1), Dia(2026, 5, 1)); c.DiaInhabil = mover; }, como);
                    // Del sábado 15 al miércoles 19 de septiembre de 2029 no hay ningún día hábil.
                    yield return Nuevo("dias-inhabiles", "cinco-seguidos", tipo, c => { Desde(c, Dia(2029, 8, 17), Dia(2029, 9, 17)); c.DiaInhabil = mover; }, como);
                    // Varias cuotas terminan en la misma fecha.
                    yield return Nuevo("dias-inhabiles", "diaria", tipo, c => { Periodo(c, 0, 1); Desde(c, Dia(2029, 9, 13), Dia(2029, 9, 14)); c.Cuotas = 8; c.DiaInhabil = mover; }, como);
                    yield return Nuevo("dias-inhabiles", "interes-en-gracia", tipo, c => { Desde(c, Dia(2026, 2, 1), Dia(2026, 3, 1)); c.InteresEnGracia = true; c.DiaInhabil = mover; }, como);
                }
        }

        private static IEnumerable<Caso> Gracia()
        {
            foreach (var tipo in Tipos)
            {
                foreach (var cobra in new[] { false, true })
                {
                    var como = cobra ? "cobra" : "no-cobra";
                    yield return Nuevo("gracia", "dos-cuotas", tipo, c => { c.Gracia = 2; c.InteresEnGracia = cobra; }, como);
                    yield return Nuevo("gracia", "maxima", tipo, c => { c.Gracia = c.Cuotas - 1; c.InteresEnGracia = cobra; }, como);
                    yield return Nuevo("gracia", "ajuste-al-inicio", tipo, c => { c.Gracia = 2; c.InteresEnGracia = cobra; c.Ajuste = ORoundingType.Begin; }, como);
                }
                // Las dos reglas escondidas: la opción de gracia actúa aunque no haya gracia.
                yield return Nuevo("gracia", "opcion-sin-gracia", tipo, c => { Desde(c, Dia(2026, 1, 1), Dia(2026, 2, 15)); c.InteresEnGracia = true; });
                // En base 30/360, un mes exacto cobra 30 días; cualquier otro plazo, los días reales.
                yield return Nuevo("gracia", "opcion-sin-gracia-mes-exacto", tipo, c => { c.BaseDias = OInterestScheme.Thirty360; c.InteresEnGracia = true; });
                yield return Nuevo("gracia", "opcion-sin-gracia-45-dias", tipo, c => { c.BaseDias = OInterestScheme.Thirty360; Desde(c, Dia(2026, 1, 1), Dia(2026, 2, 15)); c.InteresEnGracia = true; });
                yield return Nuevo("gracia", "primer-interes-real", tipo, c => { Desde(c, Dia(2026, 1, 1), Dia(2026, 2, 15)); c.InteresEnGracia = true; c.PrimerInteresReal = true; });
                yield return Nuevo("gracia", "primer-interes-real-apagado", tipo, c => { Desde(c, Dia(2026, 1, 1), Dia(2026, 2, 15)); c.PrimerInteresReal = true; });
            }
        }

        private static IEnumerable<Caso> Redondeo()
        {
            foreach (var tipo in Tipos)
            {
                foreach (var ajuste in (ORoundingType[])Enum.GetValues(typeof(ORoundingType)))
                    foreach (var decimales in new[] { false, true })
                        yield return Nuevo("redondeo", "siete-cuotas", tipo, c => { c.Cuotas = 7; c.Ajuste = ajuste; c.Decimales = decimales; },
                            Nombres.De(ajuste) + "-" + (decimales ? "decimales" : "enteros"));
                yield return Nuevo("redondeo", "cuota-negativa", tipo, c => { c.Monto = 1000m; c.Cuotas = 60; });
                yield return Nuevo("redondeo", "un-peso", tipo, c => { c.Monto = 1m; c.Cuotas = 3; });
                yield return Nuevo("redondeo", "un-centavo", tipo, c => { c.Monto = 0.01m; c.Cuotas = 3; c.Decimales = true; });
                // El interés cae justo en medio peso: 2.050 al 12 % anual son 20,5 al mes.
                yield return Nuevo("redondeo", "medio-peso", tipo, c => { c.Monto = 2050m; c.TasaAnual = 12m; c.BaseDias = OInterestScheme.Thirty360; });
                yield return Nuevo("redondeo", "cuatro-decimales", tipo, c => { c.Monto = 100017m; c.TasaAnual = 18.5m; });
                yield return Nuevo("redondeo", "monto-grande", tipo, c => { c.Monto = 98765432109.87m; c.Decimales = true; });
            }
        }

        private static IEnumerable<Caso> Tasas()
        {
            foreach (var tipo in Tipos)
            {
                foreach (var tasa in new[] { 0m, 0.01m, 3.75m, 60m })
                    yield return Nuevo("tasas", "anual-" + tasa.ToString(CultureInfo.InvariantCulture).Replace('.', '-'), tipo, c => { c.TasaAnual = tasa; c.Cuotas = 12; });
                yield return Nuevo("tasas", "una-cuota", tipo, c => c.Cuotas = 1);
                yield return Nuevo("tasas", "48-cuotas", tipo, c => { c.Cuotas = 48; c.TasaAnual = 12m; });
            }
        }

        // A ambos lados del punto donde los intentos del motor antiguo dejan de acercarse a la cuota.
        private static IEnumerable<Caso> CuotaFijaLimite()
        {
            foreach (var limite in new[] { new[] { 84, 60 }, new[] { 84, 84 }, new[] { 100, 48 }, new[] { 100, 60 }, new[] { 120, 36 }, new[] { 120, 48 }, new[] { 120, 60 } })
                yield return Nuevo("limite-cuota-fija", limite[0] + "-por-ciento-" + limite[1] + "-cuotas", OLoanTypes.DecliningFixedInstallments,
                    c => { c.TasaAnual = limite[0]; c.Cuotas = limite[1]; });
        }

        private static IEnumerable<Caso> Invalidos()
        {
            foreach (var tipo in Tipos)
            {
                yield return Nuevo("invalidos", "cero-cuotas", tipo, c => c.Cuotas = 0);
                yield return Nuevo("invalidos", "gracia-igual-a-cuotas", tipo, c => c.Gracia = c.Cuotas);
                yield return Nuevo("invalidos", "periodo-vacio", tipo, c => Periodo(c, 0, 0));
                yield return Nuevo("invalidos", "monto-cero", tipo, c => c.Monto = 0m);
                yield return Nuevo("invalidos", "monto-negativo", tipo, c => c.Monto = -1000000m);
                yield return Nuevo("invalidos", "tasa-negativa", tipo, c => c.TasaAnual = -24m);
                yield return Nuevo("invalidos", "cuotas-negativas", tipo, c => c.Cuotas = -6);
                yield return Nuevo("invalidos", "gracia-negativa", tipo, c => c.Gracia = -1);
                yield return Nuevo("invalidos", "periodo-negativo", tipo, c => Periodo(c, 0, -30));
                yield return Nuevo("invalidos", "vence-antes-de-la-entrega", tipo, c => Desde(c, Dia(2026, 3, 15), Dia(2026, 2, 15)));
            }
        }

        private static Caso Nuevo(string grupo, string nombre, OLoanTypes tipo, Action<Caso> cambio, string detalle = null)
        {
            var caso = new Caso
            {
                Grupo = grupo,
                Id = string.Join("/", new[] { grupo, nombre, detalle, Nombres.De(tipo) }.Where(parte => parte != null)),
                Monto = 1000000m,
                TasaAnual = 24m,
                Cuotas = 6,
                Inicio = Dia(2026, 1, 15),
                PrimerVencimiento = Dia(2026, 2, 15),
                Tipo = tipo,
                BaseDias = OInterestScheme.ActualActual,
                Ajuste = ORoundingType.End,
                Meses = 1,
            };
            cambio(caso);
            return caso;
        }

        private static void Periodo(Caso caso, int meses, int dias)
        {
            caso.Meses = meses;
            caso.Dias = dias;
            if (meses == 0 && dias > 0)
                caso.PrimerVencimiento = caso.Inicio.AddDays(dias);
        }

        private static void Desde(Caso caso, DateTime inicio, DateTime primerVencimiento)
        {
            caso.Inicio = inicio;
            caso.PrimerVencimiento = primerVencimiento;
        }

        private static DateTime Dia(int anio, int mes, int dia)
        {
            return new DateTime(anio, mes, dia);
        }
    }
}

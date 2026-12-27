using System;
using System.Collections.Generic;
using System.Linq;
using Modernizador.Grabador;
using OpenCBS.CoreDomain.Accounting;
using OpenCBS.CoreDomain.Contracts.Loans;
using OpenCBS.CoreDomain.Contracts.Loans.Installments;
using OpenCBS.CoreDomain.Products;
using OpenCBS.Engine;
using OpenCBS.Enums;
using OpenCBS.Shared;
using OpenCBS.Shared.Settings;

namespace Modernizador.Diagnostico
{
    /// <summary>
    /// Una sección por regla: la línea que la define, un caso y lo que ese caso demuestra.
    /// Los resultados siempre los da el sistema antiguo; aquí solo se comprueba qué forma tienen.
    /// </summary>
    internal static class ReglasDelMotor
    {
        private const string Constructor = "OpenCBS.Engine/ScheduleBuilder.cs";
        private const string Fabrica = "OpenCBS.Engine/OctopusScheduleConfigurationFactory.cs";
        private const string Interes = "OpenCBS.Engine/InstallmentCalculationPolicy/BaseInstallmentCalculationPolicy.cs";
        private const string CuotaFija = "OpenCBS.Engine/InstallmentCalculationPolicy/AnnuityInstallmentCalculationPolicy.cs";
        private const string Moneda = "OpenCBS.Shared/OCurrency.cs";
        private const string Credito = "OpenCBS.CoreDomain/Contracts/Loans/Loan.cs";
        private const string Antiguas = "OpenCBS.CoreDomain/Contracts/Loans/CalculateInstallments/";

        public static void Ejecutar(Informe informe)
        {
            FinDeMes(informe);
            PeriodosPersonalizados(informe);
            DiasInhabiles(informe);
            PrimerPeriodoLargo(informe);
            InteresRealEnLaPrimera(informe);
            AjustePrimerInteres(informe);
            BaseDelAnio(informe);
            MesesDeTreinta(informe);
            InteresPlano(informe);
            Gracia(informe);
            GraciaMaxima(informe);
            RedondeoDelMedio(informe);
            RedondeoIntermedio(informe);
            AjusteFinal(informe);
            AjusteInicial(informe);
            CuotaFijaPorIntentos(informe);
            CuotaFijaDiverge(informe);
            CuotaFijaYDiasInhabiles(informe);
            SinValidaciones(informe);
            PeriodoVacio(informe);
            OpcionesDesconocidas(informe);
            PeriodoCompartido(informe);
            CalendarioCopiado(informe);
            OtroMotor(informe);
        }

        private static void FinDeMes(Informe informe)
        {
            informe.Regla("Cada vencimiento mensual sale del anterior y no vuelve al fin de mes",
                new Cita(Constructor, 86, "GetNextDate(previous.ExpectedDate)"),
                new Cita("OpenCBS.Engine/PeriodPolicy/MonthlyPeriodPolicy.cs", 16, "date.AddMonths(1)"));
            var cuotas = Calcular(c => { c.Inicio = Dia(2025, 12, 31); c.PrimerVencimiento = Dia(2026, 1, 31); });
            informe.Texto("Primer vencimiento el 31-01-2026.");
            informe.Cuotas(cuotas);
            informe.Comprobar("febrero vence el 28 y todos los meses siguientes también, aunque tengan 30 o 31 días",
                cuotas[0].ExpectedDate.Day == 31 && cuotas.Skip(1).All(c => c.ExpectedDate.Day == 28));
            informe.Cerrar();
        }

        private static void PeriodosPersonalizados(Informe informe)
        {
            informe.Regla("Todo período distinto de un mes o un día se convierte en días, con meses de 30",
                new Cita(Fabrica, 126, "NbOfMonths*30 + _loan.InstallmentType.NbOfDays"));
            var cuotas = Calcular(c => { c.Meses = 3; c.Cuotas = 4; c.PrimerVencimiento = Dia(2026, 4, 15); });
            informe.Texto("Crédito trimestral (tres meses) en 4 cuotas, con primer vencimiento el 15-04-2026.");
            informe.Cuotas(cuotas);
            informe.Comprobar("los vencimientos avanzan 90 días exactos y no caen el día 15",
                Pares(cuotas).All(p => (p.Item2.ExpectedDate - p.Item1.ExpectedDate).Days == 90) && cuotas.Skip(1).All(c => c.ExpectedDate.Day != 15));
            informe.Cerrar();
        }

        private static void DiasInhabiles(Informe informe)
        {
            informe.Regla("Un vencimiento inhábil se mueve al final del cálculo y no arrastra a los siguientes",
                new Cita(Constructor, 49, "DateShiftPolicy.ShiftDate(i.ExpectedDate)"),
                new Cita("OpenCBS.Engine/DatePolicy/ForwardDateShiftPolicy.cs", 23, "while (_nonWorkingDayPolicy.IsNonWorkingDay(date))"),
                new Cita("OpenCBS.Engine/DatePolicy/BackwardDateShiftPolicy.cs", 23, "while (_nonWorkingDayPolicy.IsNonWorkingDay(date))"));
            Action<Caso> primero = c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Inicio = Dia(2026, 4, 1); c.PrimerVencimiento = Dia(2026, 5, 1); };
            var fijo = Calcular(primero);
            var antes = Calcular(primero, c => c.DiaInhabil = DiaInhabil.Antes);
            var despues = Calcular(primero, c => c.DiaInhabil = DiaInhabil.Despues);
            informe.Texto("Capital fijo, con vencimiento los días 1. El viernes 01-05-2026 es feriado ficticio y lo sigue un fin de semana.");
            informe.Tabla(new[] { "Cuota", "Sin mover", "Adelantar", "Atrasar", "Interés (igual en las tres)" }, fijo.Select((c, i) => new[]
            {
                c.Number.ToString(), Informe.Fecha(c.ExpectedDate), Informe.Fecha(antes[i].ExpectedDate), Informe.Fecha(despues[i].ExpectedDate), Informe.Monto(c.InterestsRepayment.Value),
            }));
            informe.Comprobar("atrasar el 01-05 llega al lunes 04-05 y adelantarlo, al jueves 30-04, que ya es otro mes",
                despues[0].ExpectedDate == Dia(2026, 5, 4) && antes[0].ExpectedDate == Dia(2026, 4, 30));
            informe.Comprobar("la cuota siguiente vuelve a calcularse desde el día 1",
                despues[1].ExpectedDate == Dia(2026, 6, 1) && antes[1].ExpectedDate == Dia(2026, 6, 1));
            informe.Comprobar("mover la fecha no cambia el capital ni el interés", MismosMontos(fijo, antes) && MismosMontos(fijo, despues));
            informe.Cerrar();
        }

        private static void PrimerPeriodoLargo(Informe informe)
        {
            informe.Regla("El interés usa un mes contado hacia atrás desde el vencimiento, no los días que pasaron",
                new Cita(Interes, 12, "GetNumberOfDays(installment.ExpectedDate)"),
                new Cita("OpenCBS.Engine/PeriodPolicy/MonthlyPeriodPolicy.cs", 30, "date - GetPreviousDate(date)"));
            var normal = Calcular(c => c.Tipo = OLoanTypes.DecliningFixedPrincipal);
            var corrido = Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Inicio = Dia(2026, 1, 1); });
            informe.Texto("Capital fijo con el mismo primer vencimiento, 15-02-2026, y dos fechas de entrega.");
            informe.Tabla(new[] { "Entrega", "Días hasta la primera cuota", "Interés de la primera cuota" }, new[]
            {
                new[] { "15-01-2026", "31", Informe.Monto(normal[0].InterestsRepayment.Value) },
                new[] { "01-01-2026", "45", Informe.Monto(corrido[0].InterestsRepayment.Value) },
            });
            informe.Comprobar("los 14 días adicionales no se cobran: el interés es el mismo", MismosMontos(normal, corrido));
            informe.Cerrar();
        }

        private static void InteresRealEnLaPrimera(Informe informe)
        {
            informe.Regla("«Cobrar interés en gracia» también decide si la primera cuota cobra los días reales",
                new Cita(Constructor, 40, "GracePeriod == 0 && configuration.ChargeInterestDuringGracePeriod"),
                new Cita(Constructor, 42, "CalculateFirstInstallmentInterest"));
            Action<Caso> largo = c => c.Inicio = Dia(2026, 1, 1);
            var apagado = Calcular(largo);
            var encendido = Calcular(largo, c => c.InteresEnGracia = true);
            informe.Texto("Cuota fija sin gracia, entregada el 01-01-2026: 45 días hasta la primera cuota.");
            Comparar(informe, "opción apagada", apagado, "opción encendida", encendido);
            informe.Comprobar("sin gracia, encender la opción sube el interés de la primera cuota de un mes a 45 días",
                encendido[0].InterestsRepayment.Value > apagado[0].InterestsRepayment.Value);
            informe.Comprobar("el capital no se recalcula, así que la primera cuota deja de ser igual a las demás",
                encendido[0].CapitalRepayment.Value == apagado[0].CapitalRepayment.Value && Total(encendido[0]) != Total(encendido[1]));
            informe.Cerrar();
        }

        private static void AjustePrimerInteres(Informe informe)
        {
            informe.Regla("El ajuste «primer interés real» solo actúa en interés plano, sin gracia y con interés en gracia encendido",
                new Cita(Constructor, 131, "ChargeActualInterestForFirstInstallment"),
                new Cita(Fabrica, 75, "PayFirstInterestRealValue"));
            var filas = new List<string[]>();
            var correcto = true;
            foreach (var tipo in new[] { OLoanTypes.Flat, OLoanTypes.DecliningFixedPrincipal, OLoanTypes.DecliningFixedInstallments })
            {
                foreach (var enGracia in new[] { false, true })
                {
                    Action<Caso> caso = c => { c.Tipo = tipo; c.Inicio = Dia(2026, 1, 1); c.InteresEnGracia = enGracia; };
                    var sin = Calcular(caso)[0].InterestsRepayment.Value;
                    var con = Calcular(caso, c => c.PrimerInteresReal = true)[0].InterestsRepayment.Value;
                    correcto &= (sin != con) == (tipo == OLoanTypes.Flat && enGracia);
                    filas.Add(new[] { Nombre(tipo), enGracia ? "encendido" : "apagado", Informe.Monto(sin), Informe.Monto(con) });
                }
            }
            informe.Texto("Entrega el 01-01-2026 (45 días). Interés de la primera cuota:");
            informe.Tabla(new[] { "Tipo", "Interés en gracia", "Ajuste apagado", "Ajuste encendido" }, filas);
            informe.Comprobar("cambia en una sola de las seis combinaciones; en las otras se ignora sin avisar", correcto);
            informe.Cerrar();
        }

        private static void BaseDelAnio(Informe informe)
        {
            informe.Regla("En base real, el año completo se decide por la fecha de vencimiento",
                new Cita(Interes, 13, "YearPolicy.GetNumberOfDays(installment.ExpectedDate)"),
                new Cita("OpenCBS.Engine/YearPolicy/ActualNumberOfDayYearPolicy.cs", 13, "IsLeapYear(date.Year) ? 366 : 365"));
            Action<Caso> caso = c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Monto = 10000000m; };
            var comun = Calcular(caso, c => { c.Inicio = Dia(2026, 12, 15); c.PrimerVencimiento = Dia(2027, 1, 15); })[0].InterestsRepayment.Value;
            var bisiesto = Calcular(caso, c => { c.Inicio = Dia(2027, 12, 15); c.PrimerVencimiento = Dia(2028, 1, 15); })[0].InterestsRepayment.Value;
            informe.Texto("Capital fijo de 10.000.000. Interés del período del 15 de diciembre al 15 de enero, 31 días:");
            informe.Tabla(new[] { "Vence", "Días del año", "Interés" }, new[]
            {
                new[] { "15-01-2027", "365", Informe.Monto(comun) },
                new[] { "15-01-2028", "366", Informe.Monto(bisiesto) },
            });
            informe.Comprobar("los 17 días de diciembre de 2027 también se dividen por 366, aunque ese año tiene 365",
                comun == Redondear(10000000m * 0.24m * 31 / 365) && bisiesto == Redondear(10000000m * 0.24m * 31 / 366));
            informe.Cerrar();
        }

        private static void MesesDeTreinta(Informe informe)
        {
            informe.Regla("Las bases 30/360 y 30/real solo existen para cuotas mensuales",
                new Cita(Fabrica, 121, "OInterestScheme.Thirty360"),
                new Cita(Fabrica, 125, "GetPolicy<IPeriodPolicy>(\"Custom\")"));
            var bases = new[] { OInterestScheme.ActualActual, OInterestScheme.ThirtyActual, OInterestScheme.Actual360, OInterestScheme.Thirty360 };
            var mensual = bases.Select(b => Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.BaseDias = b; })).ToArray();
            var quincenal = bases.Select(b => Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.BaseDias = b; c.Meses = 0; c.Dias = 14; c.PrimerVencimiento = Dia(2026, 1, 29); })).ToArray();
            informe.Texto("Capital fijo. Interés de la primera cuota según la base:");
            informe.Tabla(new[] { "Base", "Mensual", "Cada 14 días" }, bases.Select((b, i) => new[]
            {
                Nombre(b), Informe.Monto(mensual[i][0].InterestsRepayment.Value), Informe.Monto(quincenal[i][0].InterestsRepayment.Value),
            }));
            informe.Comprobar("en cuotas mensuales las cuatro bases dan intereses distintos",
                mensual.Select(m => m[0].InterestsRepayment.Value).Distinct().Count() == 4);
            informe.Comprobar("cada 14 días, 30/real es igual a real/real y 30/360 es igual a real/360",
                MismosMontos(quincenal[0], quincenal[1]) && MismosMontos(quincenal[2], quincenal[3]) && !MismosMontos(quincenal[0], quincenal[2]));
            informe.Cerrar();
        }

        private static void InteresPlano(Informe informe)
        {
            informe.Regla("El interés plano se cobra siempre sobre el monto inicial y no mira los días del mes",
                new Cita(Interes, 22, "configuration.Amount*configuration.InterestRate/numberOfPeriods/100"),
                new Cita("OpenCBS.Engine/PeriodPolicy/MonthlyPeriodPolicy.cs", 40, "return 12"));
            var real = Calcular(c => c.Tipo = OLoanTypes.Flat);
            var treinta = Calcular(c => { c.Tipo = OLoanTypes.Flat; c.BaseDias = OInterestScheme.Thirty360; });
            informe.Cuotas(real);
            informe.Comprobar("el interés es el mismo en las seis cuotas, aunque el saldo baje",
                real.All(c => c.InterestsRepayment.Value == Redondear(1000000m * 0.24m / 12)));
            informe.Comprobar("en cuotas mensuales, cambiar la base de días no cambia nada", MismosMontos(real, treinta));
            informe.Cerrar();
        }

        private static void Gracia(Informe informe)
        {
            informe.Regla("En gracia no se paga capital, y el interés no cobrado se pierde",
                new Cita(Constructor, 92, "configuration.GracePeriod < installment.Number"),
                new Cita(Constructor, 32, "ChargeInterestDuringGracePeriod"),
                new Cita("OpenCBS.Engine/InstallmentCalculationPolicy/FixedPrincipalInstallmentCalculationPolicy.cs", 13, "NumberOfInstallments - configuration.GracePeriod"));
            Action<Caso> caso = c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Gracia = 2; };
            var sin = Calcular(caso);
            var con = Calcular(caso, c => c.InteresEnGracia = true);
            informe.Texto("Capital fijo con 2 cuotas de gracia de un total de 6.");
            Comparar(informe, "sin interés en gracia", sin, "con interés en gracia", con);
            informe.Comprobar("el capital se reparte en las 4 cuotas restantes: la gracia no alarga el crédito",
                sin.Count == 6 && sin.Take(2).All(c => c.CapitalRepayment.Value == 0) && sin.Skip(2).All(c => c.CapitalRepayment.Value == 250000m));
            informe.Comprobar("si no se cobra en gracia, ese interés no aparece después: las cuotas 3 a 6 son iguales en ambos casos",
                sin.Take(2).All(c => c.InterestsRepayment.Value == 0) && MismosMontos(sin.Skip(2), con.Skip(2)));
            informe.Cerrar();
        }

        private static void GraciaMaxima(Informe informe)
        {
            informe.Regla("La gracia debe ser menor que la cantidad de cuotas",
                new Cita(Constructor, 19, "configuration.GracePeriod >= configuration.NumberOfInstallments"));
            var maxima = Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Gracia = 5; });
            var igual = Rechazo(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Gracia = 6; });
            var sinCuotas = Rechazo(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Cuotas = 0; });
            informe.Tabla(new[] { "Cuotas", "Gracia", "Resultado" }, new[]
            {
                new[] { "6", "5", "la última cuota paga " + Informe.Monto(maxima[5].CapitalRepayment.Value) + " de capital" },
                new[] { "6", "6", igual },
                new[] { "0", "0", sinCuotas },
            });
            informe.Comprobar("con una menos que las cuotas, todo el capital queda en la última", maxima[5].CapitalRepayment.Value == 1000000m);
            informe.Comprobar("si es igual se rechaza, y eso también descarta un crédito con cero cuotas",
                igual == "ArgumentException" && sinCuotas == "ArgumentException");
            informe.Cerrar();
        }

        private static void RedondeoDelMedio(Informe informe)
        {
            informe.Regla("El medio peso se redondea hacia arriba, no al par más cercano",
                new Cita("OpenCBS.Engine/RoundingPolicy/IntegerRoundingPolicy.cs", 13, "MidpointRounding.AwayFromZero"),
                new Cita("OpenCBS.Engine/RoundingPolicy/TwoDecimalRoundingPolicy.cs", 13, "MidpointRounding.AwayFromZero"));
            var interes = Calcular(c => { c.Tipo = OLoanTypes.Flat; c.Monto = 1025m; })[0].InterestsRepayment.Value;
            informe.Texto("Interés plano de un crédito de 1.025: 1.025 × 24 % ÷ 12 = 20,5.");
            informe.Tabla(new[] { "Cálculo", "Interés" }, new[]
            {
                new[] { "Sistema antiguo", Informe.Monto(interes) },
                new[] { "Redondeo por defecto de .NET (al par)", Informe.Monto(Math.Round(20.5m)) },
            });
            informe.Comprobar("el sistema antiguo cobra 21; olvidar este detalle al migrar daría 20", interes == 21m && Math.Round(20.5m) == 20m);
            informe.Cerrar();
        }

        private static void RedondeoIntermedio(Informe informe)
        {
            informe.Regla("El interés se redondea a 4 decimales en cada operación, antes del redondeo final",
                new Cita(Interes, 14, "installment.OLB * configuration.InterestRate / 100 * daysInPeriod / daysInYear"),
                new Cita(Moneda, 131, "Math.Round(result, 4, MidpointRounding.AwayFromZero)"),
                new Cita(Moneda, 167, "Math.Round(a._currency.Value / b, 4, MidpointRounding.AwayFromZero)"));
            var antiguo = Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Monto = 100017m; c.TasaAnual = 18.5m; })[0].InterestsRepayment.Value;
            var exacto = 100017m * 18.5m / 100 * 31 / 365;
            informe.Texto("Capital fijo de 100.017 al 18,5 %, 31 días. La cuenta exacta es 1.571,49998….");
            informe.Tabla(new[] { "Cálculo", "Interés" }, new[]
            {
                new[] { "Sistema antiguo: 1.571,5000 y después redondea", Informe.Monto(antiguo) },
                new[] { "Un solo redondeo al final", Informe.Monto(Redondear(exacto)) },
            });
            informe.Comprobar("el redondeo doble cobra un peso más que la cuenta directa", antiguo == Redondear(exacto) + 1);
            informe.Cerrar();
        }

        private static void AjusteFinal(Informe informe)
        {
            informe.Regla("Lo que falta o sobra por redondeo va entero a una cuota, y puede dejarla negativa",
                new Cita("OpenCBS.Engine/AdjustmentPolicy/BaseAdjustmentPolicy.cs", 13, "configuration.Amount - schedule.Sum"),
                new Cita("OpenCBS.Engine/AdjustmentPolicy/LastInstallmentAdjustmentPolicy.cs", 14, "schedule[schedule.Count - 1].CapitalRepayment"));
            var cuotas = Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Monto = 1000m; c.Cuotas = 60; });
            informe.Texto("Capital fijo de 1.000 en 60 cuotas, sin decimales: 1.000 ÷ 60 = 16,67, que se redondea a 17.");
            informe.Texto("Cuotas 57 a 60:");
            informe.Cuotas(cuotas.Skip(56));
            informe.Comprobar("el capital suma exactamente 1.000", cuotas.Sum(c => c.CapitalRepayment.Value) == 1000m);
            informe.Comprobar("para lograrlo, la última cuota tiene capital negativo", cuotas[59].CapitalRepayment.Value < 0);
            informe.Cerrar();
        }

        private static void AjusteInicial(Informe informe)
        {
            informe.Regla("Si el ajuste va en la primera cuota, el saldo se corrige pero el interés no",
                new Cita("OpenCBS.Engine/AdjustmentPolicy/FirstInstallmentAdjustmentPolicy.cs", 14, "CapitalRepayment += GetAdjustment"),
                new Cita("OpenCBS.Engine/AdjustmentPolicy/FirstInstallmentAdjustmentPolicy.cs", 17, "schedule[i].OLB = "));
            Action<Caso> caso = c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Monto = 1000m; c.Cuotas = 60; c.BaseDias = OInterestScheme.Thirty360; };
            var cuotas = Calcular(caso, c => c.Ajuste = ORoundingType.Begin);
            var segunFinal = Calcular(caso);
            var distintas = cuotas.Count(c => c.InterestsRepayment.Value != Redondear(c.OLB.Value * 0.02m));
            informe.Texto("El mismo crédito de 1.000 en 60 cuotas, en base 30/360 (2 % mensual) y con el ajuste en la primera cuota. Cuotas 1 a 4:");
            informe.Cuotas(cuotas.Take(4));
            informe.Comprobar("la primera cuota absorbe la diferencia y los saldos siguientes se corrigen",
                cuotas[0].CapitalRepayment.Value == 1000m - 17 * 59 && cuotas[1].OLB.Value == 1000m - cuotas[0].CapitalRepayment.Value);
            informe.Comprobar("los intereses son los mismos que con el ajuste al final: en " + distintas + " de 60 cuotas no corresponden al saldo que se muestra",
                distintas > 0 && segunFinal.All(c => c.InterestsRepayment.Value == Redondear(c.OLB.Value * 0.02m)) && cuotas.Select(c => c.InterestsRepayment.Value).SequenceEqual(segunFinal.Select(c => c.InterestsRepayment.Value)));
            informe.Cerrar();
        }

        private static void CuotaFijaPorIntentos(Informe informe)
        {
            informe.Regla("La cuota fija parte de la fórmula estándar y se corrige por intentos, hasta 1.000",
                new Cita(CuotaFija, 40, "numerator / (decimal)denominator"),
                new Cita(CuotaFija, 72, "annuity += "),
                new Cita(CuotaFija, 73, "Math.Abs(remainder) > 0.01m && counter < 1000"));
            var cuotas = Calcular(c => { });
            informe.Cuotas(cuotas);
            informe.Texto("La fórmula estándar da una cuota de " + Informe.Monto(Redondear(CuotaEstandar(1000000m, 24m, 6))) + ".");
            informe.Comprobar("las cinco primeras cuotas son iguales, y la última solo puede diferir por el redondeo",
                cuotas.Take(5).Select(Total).Distinct().Count() == 1 && Math.Abs(Total(cuotas[5]) - Total(cuotas[0])) <= 5);
            informe.Comprobar("la cuota no es la de la fórmula estándar, porque se corrige por los días de cada mes",
                Total(cuotas[0]) != Redondear(CuotaEstandar(1000000m, 24m, 6)));
            informe.Cerrar();
        }

        private static void CuotaFijaDiverge(Informe informe)
        {
            informe.Regla("Con tasa y plazo altos, esos intentos se alejan en vez de acercarse",
                new Cita(CuotaFija, 72, "remainder * configuration.InterestRate / (decimal)numberOfPeriods / 100 / number"),
                new Cita(CuotaFija, 73, "counter < 1000"));
            Action<Caso> absurdo = c => { c.TasaAnual = 100m; c.Cuotas = 60; };
            var cuotas = Calcular(absurdo);
            var error = Rechazo(c => { c.TasaAnual = 84m; c.Cuotas = 84; });
            var sano = Calcular(c => { c.TasaAnual = 84m; c.Cuotas = 24; });
            informe.Texto("Cuota fija de 1.000.000. La fórmula estándar sirve de referencia.");
            informe.Tabla(new[] { "Tasa anual", "Cuotas", "Fórmula estándar", "Primera cuota", "Última cuota" }, new[]
            {
                new[] { "84 %", "24", Informe.Monto(Redondear(CuotaEstandar(1000000m, 84m, 24))), Informe.Monto(Total(sano[0])), Informe.Monto(Total(sano[23])) },
                new[] { "100 %", "60", Informe.Monto(Redondear(CuotaEstandar(1000000m, 100m, 60))), Informe.Monto(Total(cuotas[0])), Informe.Monto(Total(cuotas[59])) },
                new[] { "84 %", "84", Informe.Monto(Redondear(CuotaEstandar(1000000m, 84m, 84))), error, "" },
            });
            informe.Comprobar("al 100 % en 60 cuotas, la primera cuota supera el monto del crédito y la última es negativa",
                Total(cuotas[0]) > 1000000m && Total(cuotas[59]) < 0);
            informe.Comprobar("al 84 % en 84 cuotas, el cálculo se interrumpe por desborde numérico", error == "OverflowException");
            informe.Cerrar();
        }

        private static void CuotaFijaYDiasInhabiles(Informe informe)
        {
            informe.Regla("En cuota fija, mover los días inhábiles también cambia los montos",
                new Cita(CuotaFija, 63, "DateShiftPolicy.ShiftDate(endDate)"),
                new Cita(Constructor, 49, "DateShiftPolicy.ShiftDate(i.ExpectedDate)"));
            Action<Caso> caso = c => { c.Inicio = Dia(2026, 2, 1); c.PrimerVencimiento = Dia(2026, 3, 1); };
            var fijo = Calcular(caso);
            var antes = Calcular(caso, c => c.DiaInhabil = DiaInhabil.Antes);
            var despues = Calcular(caso, c => c.DiaInhabil = DiaInhabil.Despues);
            informe.Texto("Vencimiento los días 1. El 01-03-2026 es domingo: adelantado cae el viernes 27-02, y un mes hacia atrás desde ahí tiene 31 días en vez de 28.");
            informe.Tabla(new[] { "Días inhábiles", "Cuotas 1 a 5", "Cuota 6" }, new[]
            {
                new[] { "Sin mover", Informe.Monto(Total(fijo[0])), Informe.Monto(Total(fijo[5])) },
                new[] { "Adelantar", Informe.Monto(Total(antes[0])), Informe.Monto(Total(antes[5])) },
                new[] { "Atrasar", Informe.Monto(Total(despues[0])), Informe.Monto(Total(despues[5])) },
            });
            informe.Comprobar("adelantar sube la cuota, aunque la regla R03 diga que mover la fecha no cambia los montos", Total(antes[0]) > Total(fijo[0]));
            informe.Comprobar("la cuota se busca con las fechas movidas, pero el interés que se cobra usa las fechas sin mover: el interés de la primera es el mismo y la diferencia termina en la última cuota",
                antes[0].InterestsRepayment.Value == fijo[0].InterestsRepayment.Value && Total(antes[5]) < Total(fijo[5]) - 100);
            informe.Cerrar();
        }

        private static void SinValidaciones(Informe informe)
        {
            informe.Regla("El motor no valida montos, tasas ni fechas",
                new Cita(Constructor, 13, "Period policy cannot be null"),
                new Cita(Constructor, 19, "Grace period should be less"));
            var fecha = Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.InteresEnGracia = true; c.Inicio = Dia(2026, 3, 15); });
            var monto = Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.Monto = -1000000m; });
            var tasa = Calcular(c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.TasaAnual = -24m; });
            informe.Texto("Capital fijo. Primera cuota de tres créditos imposibles:");
            informe.Tabla(new[] { "Entrada", "Capital", "Interés" }, new[]
            {
                new[] { "Primera cuota un mes antes de la entrega", Informe.Monto(fecha[0].CapitalRepayment.Value), Informe.Monto(fecha[0].InterestsRepayment.Value) },
                new[] { "Monto de -1.000.000", Informe.Monto(monto[0].CapitalRepayment.Value), Informe.Monto(monto[0].InterestsRepayment.Value) },
                new[] { "Tasa de -24 %", Informe.Monto(tasa[0].CapitalRepayment.Value), Informe.Monto(tasa[0].InterestsRepayment.Value) },
            });
            informe.Comprobar("los tres se calculan sin error y dan montos negativos",
                fecha[0].InterestsRepayment.Value < 0 && monto[0].CapitalRepayment.Value < 0 && tasa[0].InterestsRepayment.Value < 0);
            informe.Cerrar();
        }

        private static void PeriodoVacio(Informe informe)
        {
            informe.Regla("Un período de cero meses y cero días hace fallar el cálculo",
                new Cita(Fabrica, 68, "(decimal)_scheduleConfiguration"),
                new Cita("OpenCBS.Engine/PeriodPolicy/CustomPeriodPolicy.cs", 56, "GetNumberOfDays(date) / _numberOfDays"));
            var errores = new[] { OLoanTypes.Flat, OLoanTypes.DecliningFixedPrincipal, OLoanTypes.DecliningFixedInstallments }
                .Select(t => new[] { Nombre(t), Rechazo(c => { c.Tipo = t; c.Meses = 0; c.Dias = 0; }) }).ToArray();
            informe.Tabla(new[] { "Tipo", "Resultado" }, errores);
            informe.Comprobar("falla en los tres tipos, por dividir por cero días", errores.All(e => e[1] == "OverflowException"));
            informe.Cerrar();
        }

        private static void OpcionesDesconocidas(Informe informe)
        {
            informe.Regla("El ajuste «aproximado» se trata como «última cuota», y un tipo sin fórmula se rechaza",
                new Cita(Fabrica, 176, "Last installment"),
                new Cita(Fabrica, 112, "string.Empty"),
                new Cita(Constructor, 16, "Installment calculation policy cannot be null"));
            Action<Caso> caso = c => c.Monto = 1000001m;
            var final = Calcular(caso);
            var aproximado = Calcular(caso, c => c.Ajuste = ORoundingType.Approximate);
            var personalizado = Rechazo(c => c.Tipo = OLoanTypes.CustomLoanType);
            informe.Tabla(new[] { "Opción", "Resultado" }, new[]
            {
                new[] { "Ajuste «última cuota»", "última cuota de " + Informe.Monto(Total(final[5])) },
                new[] { "Ajuste «aproximado»", "última cuota de " + Informe.Monto(Total(aproximado[5])) },
                new[] { "Tipo de crédito personalizado", personalizado },
            });
            informe.Comprobar("«aproximado» y «última cuota» dan la misma tabla", MismosMontos(final, aproximado));
            informe.Comprobar("el tipo personalizado se rechaza en este motor", personalizado == "ArgumentException");
            informe.Cerrar();
        }

        private static void PeriodoCompartido(Informe informe)
        {
            informe.Regla("Dos créditos preparados a la vez comparten la duración del período",
                new Cita(Fabrica, 125, "(CustomPeriodPolicy)GetPolicy"),
                new Cita("OpenCBS.Engine/PeriodPolicy/CustomPeriodPolicy.cs", 51, "_numberOfDays = numberOfDays"));
            Action<Caso> cada14 = c => { c.Meses = 0; c.Dias = 14; c.PrimerVencimiento = Dia(2026, 1, 29); c.Tipo = OLoanTypes.DecliningFixedPrincipal; };
            var solo = Calcular(cada14);
            var fabrica = MotorAntiguo.CrearFabrica();
            var primero = MotorAntiguo.Configurar(Crear(cada14), fabrica);
            MotorAntiguo.Configurar(Crear(c => c.Meses = 3), fabrica);
            var mezclado = new ScheduleBuilder().BuildSchedule(primero);
            informe.Texto("Se prepara un crédito cada 14 días; antes de calcularlo, se prepara otro trimestral con la misma fábrica.");
            informe.Tabla(new[] { "Cuota", "Vence, calculado solo", "Interés", "Vence, con otro crédito en medio", "Interés" }, solo.Take(3).Select((c, i) => new[]
            {
                c.Number.ToString(), Informe.Fecha(c.ExpectedDate), Informe.Monto(c.InterestsRepayment.Value), Informe.Fecha(mezclado[i].ExpectedDate), Informe.Monto(mezclado[i].InterestsRepayment.Value),
            }));
            informe.Comprobar("el crédito de 14 días termina con vencimientos cada 90 días y otro interés",
                (mezclado[1].ExpectedDate - mezclado[0].ExpectedDate).Days == 90 && !MismosMontos(solo, mezclado));
            informe.Cerrar();
        }

        private static void CalendarioCopiado(Informe informe)
        {
            informe.Regla("Los feriados se copian al crear la fábrica; los que se agregan después no cuentan",
                new Cita(Fabrica, 35, "nonWorkingDate.PublicHolidays"),
                new Cita(Fabrica, 37, "holidayPolicy.AddHoliday(pair.Key)"));
            Action<Caso> caso = c => { c.Tipo = OLoanTypes.DecliningFixedPrincipal; c.DiaInhabil = DiaInhabil.Despues; c.Inicio = Dia(2026, 2, 10); c.PrimerVencimiento = Dia(2026, 3, 10); };
            var fabrica = MotorAntiguo.CrearFabrica();
            var feriados = NonWorkingDateSingleton.GetInstance(MotorAntiguo.Clave).PublicHolidays;
            feriados.Add(Dia(2026, 3, 10), "Feriado agregado con el programa abierto");
            var abierta = new ScheduleBuilder().BuildSchedule(MotorAntiguo.Configurar(Crear(caso), fabrica))[0].ExpectedDate;
            var calendario = NonWorkingDateSingleton.GetInstance(MotorAntiguo.Clave);
            var nueva = new ScheduleBuilder().BuildSchedule(MotorAntiguo.Configurar(Crear(caso),
                new OctopusScheduleConfigurationFactory(calendario, ApplicationSettings.GetInstance(MotorAntiguo.Clave))))[0].ExpectedDate;
            feriados.Remove(Dia(2026, 3, 10));
            informe.Texto("Vencimiento el martes 10-03-2026, atrasando los días inhábiles. Ese día se agrega como feriado.");
            informe.Tabla(new[] { "Fábrica", "Vence" }, new[]
            {
                new[] { "Creada antes del feriado", Informe.Fecha(abierta) },
                new[] { "Creada después", Informe.Fecha(nueva) },
            });
            informe.Comprobar("la fábrica que ya existía no se entera del feriado nuevo", abierta == Dia(2026, 3, 10) && nueva == Dia(2026, 3, 11));
            informe.Cerrar();
        }

        private static void OtroMotor(Informe informe)
        {
            informe.Regla("Hay otro motor de cuotas, más antiguo, que entiende distinto los mismos datos",
                new Cita(Credito, 1007, "CalculateInstallments(bool pChangeDate)"),
                new Cita(Credito, 948, "AddMonths(_installmentType.NbOfMonths * pInstallmentNumber)"),
                new Cita(Antiguas + "Declining/FixedInstallmentStrategy.cs", 76, "olb.Value*Convert.ToDecimal(_contract.InterestRate)"),
                new Cita(Antiguas + "Flat/FlatStrategy.cs", 178, "schedule[0].CapitalRepayment += totalInterest - sumOfInterest"));
            Action<Caso> caso = c => { c.Inicio = Dia(2025, 12, 31); c.PrimerVencimiento = Dia(2026, 1, 31); c.BaseDias = OInterestScheme.Thirty360; };
            var nuevo = Calcular(caso);
            var viejo = CalcularConElMasAntiguo(Crear(caso));
            informe.Texto("Cuota fija en base 30/360, con primer vencimiento el 31-01-2026. Los dos reciben la tasa 0,24.");
            informe.Tabla(new[] { "Cuota", "Vence (motor de las pantallas)", "Interés", "Vence (motor más antiguo)", "Interés" }, nuevo.Select((c, i) => new[]
            {
                c.Number.ToString(), Informe.Fecha(c.ExpectedDate), Informe.Monto(c.InterestsRepayment.Value), Informe.Fecha(viejo[i].ExpectedDate), Informe.Monto(viejo[i].InterestsRepayment.Value),
            }));
            informe.Comprobar("el más antiguo toma 0,24 como tasa por cuota, no anual: cobra 240.000 en la primera, contra 20.000",
                nuevo[0].InterestsRepayment.Value == 20000m && viejo[0].InterestsRepayment.Value == 240000m);
            informe.Comprobar("el más antiguo sí vuelve al 31 de marzo después de febrero",
                viejo[2].ExpectedDate == Dia(2026, 3, 31) && nuevo[2].ExpectedDate == Dia(2026, 3, 28));

            var plano = CalcularConElMasAntiguo(Crear(c => { c.Tipo = OLoanTypes.Flat; c.Monto = 1000m; c.TasaAnual = 2.55m; c.Cuotas = 4; c.Ajuste = ORoundingType.Begin; }));
            informe.Cerrar();
            informe.Texto("Interés plano en el motor más antiguo: 1.000 en 4 cuotas a una tasa de 2,55 % por cuota, con el ajuste en la primera. El interés total es 102, y 102 ÷ 4 = 25,5 se redondea a 26.");
            informe.Cuotas(plano);
            informe.Comprobar("los 2 que sobran de interés se descuentan del capital: suma " + Informe.Monto(plano.Sum(c => c.CapitalRepayment.Value)) + " en vez de 1.000",
                plano.Sum(c => c.CapitalRepayment.Value) == 998m && plano.Sum(c => c.InterestsRepayment.Value) == 104m);
            informe.Cerrar();
        }

        private static List<Installment> CalcularConElMasAntiguo(Caso caso)
        {
            // Mismos ajustes que el otro motor, para que la única diferencia sea la fórmula.
            MotorAntiguo.Configurar(caso, MotorAntiguo.CrearFabrica());
            var producto = new LoanProduct
            {
                LoanType = caso.Tipo,
                InterestScheme = caso.BaseDias,
                RoundingType = caso.Ajuste,
                ChargeInterestWithinGracePeriod = caso.InteresEnGracia,
                InstallmentType = new InstallmentType { NbOfMonths = caso.Meses, NbOfDays = caso.Dias },
                Currency = new Currency { Name = "Demo", UseCents = caso.Decimales },
            };
            // Este constructor calcula las cuotas por su cuenta, con el motor más antiguo.
            return new Loan(producto, caso.Monto, caso.TasaAnual / 100m, caso.Cuotas, caso.Gracia, caso.Inicio, null,
                ApplicationSettings.GetInstance(MotorAntiguo.Clave), NonWorkingDateSingleton.GetInstance(MotorAntiguo.Clave),
                null, (ChartOfAccounts)null).InstallmentList;
        }

        private static List<Installment> Calcular(params Action<Caso>[] cambios)
        {
            return MotorAntiguo.Calcular(Crear(cambios));
        }

        private static string Rechazo(Action<Caso> cambio)
        {
            try
            {
                Calcular(cambio);
                return "sin error";
            }
            catch (Exception error)
            {
                // Solo el tipo: los mensajes de .NET cambian con el idioma y la versión.
                return error.GetType().Name;
            }
        }

        private static Caso Crear(params Action<Caso>[] cambios)
        {
            var caso = new Caso
            {
                Monto = 1000000m,
                TasaAnual = 24m,
                Cuotas = 6,
                Inicio = Dia(2026, 1, 15),
                PrimerVencimiento = Dia(2026, 2, 15),
                Tipo = OLoanTypes.DecliningFixedInstallments,
                BaseDias = OInterestScheme.ActualActual,
                Ajuste = ORoundingType.End,
                DiaInhabil = DiaInhabil.NoMover,
                Meses = 1,
            };
            foreach (var cambio in cambios)
                cambio(caso);
            return caso;
        }

        private static void Comparar(Informe informe, string nombreA, List<Installment> a, string nombreB, List<Installment> b)
        {
            informe.Tabla(new[] { "Cuota", "Capital, " + nombreA, "Interés", "Capital, " + nombreB, "Interés" }, a.Select((c, i) => new[]
            {
                c.Number.ToString(),
                Informe.Monto(c.CapitalRepayment.Value), Informe.Monto(c.InterestsRepayment.Value),
                Informe.Monto(b[i].CapitalRepayment.Value), Informe.Monto(b[i].InterestsRepayment.Value),
            }));
        }

        private static bool MismosMontos(IEnumerable<Installment> a, IEnumerable<Installment> b)
        {
            return a.Select(c => Tuple.Create(c.CapitalRepayment.Value, c.InterestsRepayment.Value))
                .SequenceEqual(b.Select(c => Tuple.Create(c.CapitalRepayment.Value, c.InterestsRepayment.Value)));
        }

        private static IEnumerable<Tuple<Installment, Installment>> Pares(List<Installment> cuotas)
        {
            return cuotas.Zip(cuotas.Skip(1), Tuple.Create);
        }

        private static decimal Total(Installment cuota)
        {
            return cuota.CapitalRepayment.Value + cuota.InterestsRepayment.Value;
        }

        // Fórmula de libro, solo como referencia. No sale del sistema antiguo.
        private static decimal CuotaEstandar(decimal monto, decimal tasaAnual, int cuotas)
        {
            var mensual = (double)tasaAnual / 1200;
            return (decimal)((double)monto * mensual / (1 - Math.Pow(1 + mensual, -cuotas)));
        }

        private static decimal Redondear(decimal monto)
        {
            return Math.Round(monto, 0, MidpointRounding.AwayFromZero);
        }

        private static string Nombre(OLoanTypes tipo)
        {
            return tipo == OLoanTypes.Flat ? "Interés plano" : tipo == OLoanTypes.DecliningFixedPrincipal ? "Capital fijo" : "Cuota fija";
        }

        private static string Nombre(OInterestScheme baseDias)
        {
            switch (baseDias)
            {
                case OInterestScheme.ActualActual: return "Real/real";
                case OInterestScheme.ThirtyActual: return "30/real";
                case OInterestScheme.Actual360: return "Real/360";
                default: return "30/360";
            }
        }

        private static DateTime Dia(int anio, int mes, int dia)
        {
            return new DateTime(anio, mes, dia);
        }
    }
}

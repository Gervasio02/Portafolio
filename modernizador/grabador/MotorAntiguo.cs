using System;
using System.Collections.Generic;
using OpenCBS.CoreDomain.Accounting;
using OpenCBS.CoreDomain.Contracts.Loans;
using OpenCBS.CoreDomain.Contracts.Loans.Installments;
using OpenCBS.CoreDomain.Products;
using OpenCBS.Engine;
using OpenCBS.Engine.Interfaces;
using OpenCBS.Enums;
using OpenCBS.Shared;
using OpenCBS.Shared.Settings;

namespace Modernizador.Grabador
{
    /// <summary>
    /// Llama al motor antiguo por el mismo camino que sus pantallas:
    /// LoanServices.SimulateScheduleCreation, sin la ventana de error.
    /// </summary>
    internal static class MotorAntiguo
    {
        public const string Clave = "modernizador";

        // Una sola para todos los casos, igual que LoanServices en la aplicación original.
        private static readonly OctopusScheduleConfigurationFactory Fabrica = CrearFabrica();

        public static List<Installment> Calcular(Caso caso)
        {
            return new ScheduleBuilder().BuildSchedule(Configurar(caso, Fabrica));
        }

        public static IScheduleConfiguration Configurar(Caso caso, OctopusScheduleConfigurationFactory fabrica)
        {
            var ajustes = ApplicationSettings.GetInstance(Clave);
            ajustes.UpdateParameter(OGeneralSettings.DONOTSKIPWEEKENDSININSTALLMENTSDATE, caso.DiaInhabil == DiaInhabil.NoMover);
            ajustes.UpdateParameter(OGeneralSettings.INCREMENTALDURINGDAYOFF, caso.DiaInhabil == DiaInhabil.Despues);
            ajustes.UpdateParameter(OGeneralSettings.PAYFIRSTINSTALLMENTREALVALUE, caso.PrimerInteresReal);

            var credito = new Loan
            {
                Amount = caso.Monto,
                InterestRate = caso.TasaAnual / 100m,
                NbOfInstallments = caso.Cuotas,
                GracePeriod = caso.Gracia,
                StartDate = caso.Inicio,
                FirstInstallmentDate = caso.PrimerVencimiento,
                ScheduleType = caso.Tipo,
                InstallmentType = new InstallmentType { NbOfMonths = caso.Meses, NbOfDays = caso.Dias },
                Product = new LoanProduct
                {
                    LoanType = caso.Tipo,
                    InterestScheme = caso.BaseDias,
                    RoundingType = caso.Ajuste,
                    ChargeInterestWithinGracePeriod = caso.InteresEnGracia,
                    Currency = new Currency { Name = "Demo", UseCents = caso.Decimales },
                },
            };

            return fabrica
                .Init()
                .WithLoan(credito)
                .Finish()
                .GetConfiguration();
        }

        public static OctopusScheduleConfigurationFactory CrearFabrica()
        {
            var calendario = NonWorkingDateSingleton.GetInstance(Clave);
            calendario.WeekEndDay1 = (int)DayOfWeek.Saturday;
            calendario.WeekEndDay2 = (int)DayOfWeek.Sunday;
            calendario.PublicHolidays = Feriados();
            return new OctopusScheduleConfigurationFactory(calendario, ApplicationSettings.GetInstance(Clave));
        }

        // Calendario ficticio: dos feriados pegados a un fin de semana y uno aislado.
        private static Dictionary<DateTime, string> Feriados()
        {
            return new Dictionary<DateTime, string>
            {
                { new DateTime(2026, 5, 1), "Feriado de prueba 1" },
                { new DateTime(2026, 9, 18), "Feriado de prueba 2" },
                { new DateTime(2026, 12, 25), "Feriado de prueba 3" },
                { new DateTime(2027, 1, 1), "Feriado de prueba 4" },
            };
        }
    }
}

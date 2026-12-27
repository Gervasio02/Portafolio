using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace Modernizador.Grabador
{
    /// <summary>
    /// Uso: grabador &lt;archivo de salida&gt; [paso]. Con paso 13 calcula uno de cada 13 casos,
    /// para una revisión rápida; sin paso los calcula todos (unos minutos).
    /// </summary>
    internal static class Program
    {
        private static int Main(string[] args)
        {
            var paso = 1;
            if (args.Length < 1 || args.Length > 2 || (args.Length == 2 && (!int.TryParse(args[1], out paso) || paso < 1)))
            {
                Console.Error.WriteLine("Uso: grabador <archivo de salida> [paso]");
                return 2;
            }
            CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
            CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;

            int posicion = 0, casos = 0, cuotas = 0, rechazos = 0;
            var reloj = Stopwatch.StartNew();
            var salida = Path.GetFullPath(args[0]);
            Directory.CreateDirectory(Path.GetDirectoryName(salida));
            using (var archivo = new StreamWriter(salida, false, new UTF8Encoding(false)) { NewLine = "\n" })
            {
                foreach (var caso in Malla.Casos())
                {
                    if (posicion++ % paso != 0)
                        continue;
                    casos++;
                    archivo.WriteLine("# " + caso.Id);
                    try
                    {
                        foreach (var cuota in MotorAntiguo.Calcular(caso))
                        {
                            cuotas++;
                            // El decimal se escribe tal cual, sin redondear: tolerancia cero.
                            archivo.WriteLine(string.Join(";",
                                cuota.Number.ToString(CultureInfo.InvariantCulture),
                                cuota.ExpectedDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                                cuota.CapitalRepayment.Value.ToString(CultureInfo.InvariantCulture),
                                cuota.InterestsRepayment.Value.ToString(CultureInfo.InvariantCulture),
                                cuota.OLB.Value.ToString(CultureInfo.InvariantCulture)));
                        }
                    }
                    catch (Exception error)
                    {
                        // Solo el tipo: los mensajes de .NET cambian con el idioma y la versión.
                        rechazos++;
                        archivo.WriteLine("rechazado;" + error.GetType().FullName);
                    }
                }
            }

            Console.WriteLine("Entorno:  " + RuntimeInformation.FrameworkDescription + " en " + RuntimeInformation.OSDescription);
            Console.WriteLine("Motor:    " + Huella(typeof(OpenCBS.Engine.ScheduleBuilder).Assembly.Location));
            Console.WriteLine("Dominio:  " + Huella(typeof(OpenCBS.CoreDomain.Contracts.Loans.Loan).Assembly.Location));
            Console.WriteLine("Casos:    " + casos + " (" + rechazos + " rechazados), " + cuotas + " cuotas, " + reloj.ElapsedMilliseconds + " ms");
            Console.WriteLine("Salida:   " + Huella(salida));
            return casos == rechazos ? 1 : 0;
        }

        private static string Huella(string ruta)
        {
            using (var sha = SHA256.Create())
            using (var archivo = File.OpenRead(ruta))
                return BitConverter.ToString(sha.ComputeHash(archivo)).Replace("-", "").ToLowerInvariant();
        }
    }
}

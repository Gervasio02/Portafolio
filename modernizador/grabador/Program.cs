using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace Modernizador.Grabador
{
    /// <summary>
    /// grabador elegidos &lt;archivo&gt; y grabador azar &lt;archivo&gt; graban los casos con su resultado.
    /// grabador malla &lt;archivo&gt; [paso] recorre todas las opciones; con paso 13 calcula uno de
    /// cada 13 casos, para una revisión rápida, y sin paso los calcula todos (unos minutos).
    /// </summary>
    internal static class Program
    {
        private static int Main(string[] args)
        {
            CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
            CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;

            var paso = 1;
            if (args.Length == 2 && args[0] == "elegidos")
                return GrabarCasos(args[1], "Casos elegidos a mano, con datos ficticios", CasosElegidos.Lista());
            if (args.Length == 2 && args[0] == "azar")
                return GrabarCasos(args[1], "Casos al azar con semilla " + CasosAlAzar.Semilla + ", con datos ficticios", CasosAlAzar.Lista());
            if (args.Length == 2 && args[0] == "malla")
                return GrabarMalla(args[1], paso);
            if (args.Length == 3 && args[0] == "malla" && int.TryParse(args[2], out paso) && paso > 0)
                return GrabarMalla(args[1], paso);
            Console.Error.WriteLine("Uso: grabador elegidos <archivo> | grabador azar <archivo> | grabador malla <archivo> [paso]");
            return 2;
        }

        private static int GrabarCasos(string archivo, string descripcion, List<Caso> casos)
        {
#if !NET48
            Console.Error.WriteLine("La referencia se graba solo con el sistema antiguo en .NET Framework. Para revisar este entorno, usa el comparador.");
            return 2;
#else
            var reloj = Stopwatch.StartNew();
            var ruta = Path.GetFullPath(archivo);
            Directory.CreateDirectory(Path.GetDirectoryName(ruta));
            ArchivoDeCasos.Escribir(ruta, descripcion, casos);
            Console.WriteLine(Path.GetFileName(ruta) + ": " + casos.Count + " casos, " + reloj.ElapsedMilliseconds + " ms, " + Huella(ruta));
            return 0;
#endif
        }

        private static int GrabarMalla(string ruta, int paso)
        {
            int posicion = 0, casos = 0, cuotas = 0, rechazos = 0;
            var reloj = Stopwatch.StartNew();
            var salida = Path.GetFullPath(ruta);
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

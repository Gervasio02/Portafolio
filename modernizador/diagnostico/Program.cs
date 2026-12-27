using System;
using System.Globalization;
using System.Runtime.InteropServices;

namespace Modernizador.Diagnostico
{
    internal static class Program
    {
        private const string Encabezado =
            "# Evidencia del diagnóstico\n\n" +
            "Archivo generado por `modernizador/diagnostico`: no lo edites a mano. Cada regla del\n" +
            "[diagnóstico](diagnostico.md) tiene aquí la línea de código que la define y un caso calculado por el\n" +
            "sistema antiguo, con datos ficticios. Si una cita o una comprobación deja de cumplirse, el programa falla.\n\n" +
            "Salvo que se indique otra cosa, el crédito es de 1.000.000 al 24 % anual en 6 cuotas mensuales, entregado el\n" +
            "15-01-2026, con primer vencimiento el 15-02-2026, base real/real, montos enteros, ajuste en la última cuota,\n" +
            "sin gracia y sin mover los días inhábiles. Los feriados son ficticios.\n\n";

        private static int Main(string[] args)
        {
            if (args.Length != 2)
            {
                Console.Error.WriteLine("Uso: diagnostico <raíz del repositorio> <archivo de salida>");
                return 2;
            }
            CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
            CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;

            var informe = new Informe(args[0]);
            ReglasDelMotor.Ejecutar(informe);
            informe.Guardar(args[1], Encabezado);

            Console.WriteLine(RuntimeInformation.FrameworkDescription + ": " + informe.Reglas + " reglas, " + informe.Fallas.Count + " fallas");
            foreach (var falla in informe.Fallas)
                Console.Error.WriteLine(falla);
            return informe.Fallas.Count == 0 ? 0 : 1;
        }
    }
}

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;

namespace Modernizador.Grabador
{
    /// <summary>
    /// Escribe las entradas y el resultado del motor antiguo en JSON, un caso por línea para que un
    /// cambio se vea en git. .NET Framework no trae un escritor de JSON y estos textos no necesitan escape.
    /// </summary>
    internal static class ArchivoDeCasos
    {
        public static void Escribir(string ruta, string descripcion, IList<Caso> casos)
        {
            var repetido = casos.GroupBy(caso => caso.Id).FirstOrDefault(grupo => grupo.Count() > 1);
            if (repetido != null)
                throw new InvalidOperationException("Caso repetido: " + repetido.Key);

            using (var archivo = new StreamWriter(ruta, false, new UTF8Encoding(false)) { NewLine = "\n" })
            {
                archivo.WriteLine("{");
                archivo.WriteLine("  \"descripcion\": " + Texto(descripcion) + ",");
                archivo.WriteLine("  \"origen\": \"OpenCBS Desktop 3474ff2, .NET Framework 4.8\",");
                archivo.WriteLine("  \"columnas\": [\"numero\", \"vencimiento\", \"capital\", \"interes\", \"saldo\"],");
                archivo.WriteLine("  \"finDeSemana\": [\"sabado\", \"domingo\"],");
                archivo.WriteLine("  \"feriados\": [" + string.Join(", ", MotorAntiguo.Feriados.Select(Fecha)) + "],");
                archivo.WriteLine("  \"casos\": [");
                for (var i = 0; i < casos.Count; i++)
                    archivo.WriteLine("    " + Linea(casos[i]) + (i < casos.Count - 1 ? "," : ""));
                archivo.WriteLine("  ]");
                archivo.WriteLine("}");
            }
        }

        private static string Linea(Caso caso)
        {
            return "{\"id\":" + Texto(caso.Id) +
                ",\"grupo\":" + Texto(caso.Grupo) +
                ",\"tipo\":" + Texto(Nombres.De(caso.Tipo)) +
                ",\"monto\":" + Numero(caso.Monto) +
                ",\"tasaAnual\":" + Numero(caso.TasaAnual) +
                ",\"cuotas\":" + Numero(caso.Cuotas) +
                ",\"entrega\":" + Fecha(caso.Inicio) +
                ",\"primerVencimiento\":" + Fecha(caso.PrimerVencimiento) +
                ",\"meses\":" + Numero(caso.Meses) +
                ",\"dias\":" + Numero(caso.Dias) +
                ",\"baseDias\":" + Texto(Nombres.De(caso.BaseDias)) +
                ",\"gracia\":" + Numero(caso.Gracia) +
                ",\"interesEnGracia\":" + Logico(caso.InteresEnGracia) +
                ",\"primerInteresReal\":" + Logico(caso.PrimerInteresReal) +
                ",\"diaInhabil\":" + Texto(Nombres.De(caso.DiaInhabil)) +
                ",\"ajuste\":" + Texto(Nombres.De(caso.Ajuste)) +
                ",\"decimales\":" + Logico(caso.Decimales) +
                "," + Resultado(caso) + "}";
        }

        private static string Resultado(Caso caso)
        {
            try
            {
                return "\"esperado\":[" + string.Join(",", MotorAntiguo.Calcular(caso).Select(cuota => "[" + string.Join(",",
                    Numero(cuota.Number),
                    Fecha(cuota.ExpectedDate),
                    Numero(cuota.CapitalRepayment.Value),
                    Numero(cuota.InterestsRepayment.Value),
                    Numero(cuota.OLB.Value)) + "]")) + "]";
            }
            catch (Exception error)
            {
                // Solo el tipo: los mensajes de .NET cambian con el idioma y la versión.
                return "\"rechazo\":" + Texto(error.GetType().Name);
            }
        }

        // Dividir por este uno quita los ceros sobrantes sin redondear: 1000.0000 queda en 1000.
        private static string Numero(decimal valor)
        {
            return valor == 0m ? "0" : (valor / 1.0000000000000000000000000000m).ToString(CultureInfo.InvariantCulture);
        }

        private static string Fecha(DateTime fecha)
        {
            return Texto(fecha.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        }

        private static string Texto(string texto)
        {
            return "\"" + texto + "\"";
        }

        private static string Logico(bool valor)
        {
            return valor ? "true" : "false";
        }
    }
}

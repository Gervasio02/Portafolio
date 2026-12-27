using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using OpenCBS.CoreDomain.Contracts.Loans.Installments;

namespace Modernizador.Diagnostico
{
    /// <summary>
    /// Escribe la evidencia en Markdown y anota cada comprobación que no se cumple.
    /// </summary>
    internal sealed class Informe
    {
        private const string Original = "modernizador/antiguo/original/";
        private static readonly NumberFormatInfo Numeros = new NumberFormatInfo
        {
            NumberDecimalSeparator = ",",
            NumberGroupSeparator = ".",
        };

        private readonly string _raiz;
        private readonly StringBuilder _texto = new StringBuilder();

        public Informe(string raiz)
        {
            _raiz = raiz;
        }

        public List<string> Fallas { get; } = new List<string>();

        public int Reglas { get; private set; }

        public void Regla(string titulo, params Cita[] citas)
        {
            Reglas++;
            Linea("## R" + Reglas.ToString("00") + ". " + titulo);
            Linea("");
            Linea("Código: " + string.Join(", ", citas.Select(Enlazar)) + ".");
            Linea("");
        }

        public void Texto(string texto)
        {
            Linea(texto);
            Linea("");
        }

        public void Comprobar(string afirmacion, bool cumple)
        {
            Linea("- " + (cumple ? "Comprobado" : "**NO SE CUMPLE**") + ": " + afirmacion);
            if (!cumple)
                Fallas.Add("R" + Reglas.ToString("00") + ": " + afirmacion);
        }

        public void Cerrar()
        {
            Linea("");
        }

        /// <summary>Una columna de fecha y monto por cada variante, para verlas lado a lado.</summary>
        public void Tabla(string[] columnas, IEnumerable<string[]> filas)
        {
            Linea("| " + string.Join(" | ", columnas) + " |");
            Linea("|" + string.Concat(columnas.Select(c => " --- |")));
            foreach (var fila in filas)
                Linea("| " + string.Join(" | ", fila) + " |");
            Linea("");
        }

        public void Cuotas(IEnumerable<Installment> cuotas)
        {
            Tabla(new[] { "Cuota", "Vence", "Capital", "Interés", "Total", "Saldo antes de pagar" }, cuotas.Select(c => new[]
            {
                c.Number.ToString(CultureInfo.InvariantCulture),
                Fecha(c.ExpectedDate),
                Monto(c.CapitalRepayment.Value),
                Monto(c.InterestsRepayment.Value),
                Monto(c.CapitalRepayment.Value + c.InterestsRepayment.Value),
                Monto(c.OLB.Value),
            }));
        }

        public static string Fecha(DateTime fecha)
        {
            return fecha.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture);
        }

        public static string Monto(decimal monto)
        {
            return monto.ToString("#,##0.####", Numeros);
        }

        public void Guardar(string ruta, string encabezado)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(ruta)));
            File.WriteAllText(ruta, encabezado + _texto.ToString().TrimEnd('\n') + "\n", new UTF8Encoding(false));
        }

        // La cita debe seguir apuntando a la línea que dice: si el texto no está ahí, es una falla.
        private string Enlazar(Cita cita)
        {
            var lineas = File.ReadAllLines(Path.Combine(_raiz, Original + cita.Archivo));
            if (cita.Linea > lineas.Length || !lineas[cita.Linea - 1].Contains(cita.Fragmento))
                Fallas.Add("Cita incorrecta: " + cita.Archivo + ":" + cita.Linea + " no contiene «" + cita.Fragmento + "»");
            return "[" + Path.GetFileName(cita.Archivo) + ":" + cita.Linea + "](../../" + Original + cita.Archivo + "#L" + cita.Linea + ")";
        }

        private void Linea(string texto)
        {
            _texto.Append(texto).Append('\n');
        }
    }

    internal sealed class Cita
    {
        public Cita(string archivo, int linea, string fragmento)
        {
            Archivo = archivo;
            Linea = linea;
            Fragmento = fragmento;
        }

        public string Archivo { get; }

        public int Linea { get; }

        public string Fragmento { get; }
    }
}

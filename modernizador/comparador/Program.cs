using System.Diagnostics;
using System.Globalization;
using System.Text;
using Modernizador.Comparador;

CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
var reloj = Stopwatch.StartNew();

switch (args)
{
    case ["antiguo", _, ..]:
        // El motor antiguo en este entorno contra lo grabado en .NET Framework: cero diferencias.
        var iguales = true;
        foreach (var ruta in args[1..])
        {
            var archivo = ArchivoDeCasos.Leer(ruta);
            var distintos = Revision.Revisar(new MotorOpenCbs("Antiguo"), archivo.Casos);
            Console.WriteLine($"{Path.GetFileName(ruta)}: {archivo.Casos.Count} casos, {distintos.Count} con diferencias, {reloj.ElapsedMilliseconds} ms");
            foreach (var caso in distintos.Take(20))
                Console.Error.WriteLine($"  {caso.Caso.Id}: {caso.Diferencias[0]} y {caso.Diferencias.Count - 1} más");
            iguales &= distintos.Count == 0;
        }
        return iguales ? 0 : 1;

    case ["errores", var elegidos, var alAzar, var salida]:
        var (texto, sinDetectar) = InformeDeErrores.Generar(ArchivoDeCasos.Leer(elegidos).Casos, ArchivoDeCasos.Leer(alAzar).Casos);
        File.WriteAllText(salida, texto, new UTF8Encoding(false));
        Console.WriteLine($"{ErroresPreparados.Lista.Count} errores preparados, {sinDetectar.Count} sin detectar, {reloj.ElapsedMilliseconds} ms");
        foreach (var nombre in sinDetectar)
            Console.Error.WriteLine("Sin detectar: " + nombre);
        return sinDetectar.Count == 0 ? 0 : 1;

    default:
        Console.Error.WriteLine("Uso: comparador antiguo <archivo de casos>... | comparador errores <elegidos> <azar> <informe>");
        return 2;
}

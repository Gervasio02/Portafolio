using System.Diagnostics;
using System.Globalization;
using System.Text;
using Modernizador.Comparador;
using Modernizador.Grabador;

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
            var distintos = Revision.Revisar(new MotorOpenCbs(), archivo.Casos);
            Console.WriteLine($"{Path.GetFileName(ruta)}: {archivo.Casos.Count} casos, {distintos.Count} con diferencias, {reloj.ElapsedMilliseconds} ms");
            foreach (var caso in distintos.Take(20))
                Console.Error.WriteLine($"  {caso.Caso.Id}: {caso.Diferencias[0]} y {caso.Diferencias.Count - 1} más");
            iguales &= distintos.Count == 0;
        }
        return iguales ? 0 : 1;

    case ["nuevo", var rutaAceptadas, _, ..]:
        // El módulo nuevo contra lo grabado: solo se permiten las diferencias que aprobó una persona.
        var casos = 0;
        var revisados = new List<CasoRevisado>();
        foreach (var ruta in args[2..])
        {
            var archivo = ArchivoDeCasos.Leer(ruta);
            casos += archivo.Casos.Count;
            revisados.AddRange(Revision.Revisar(new MotorNuevo(new(archivo.Feriados)), archivo.Casos));
        }
        var aceptadas = DiferenciasAceptadas.Leer(rutaAceptadas);
        var problemas = aceptadas.Problemas(revisados);
        Console.WriteLine($"{casos} casos, {revisados.Count} con diferencias, {aceptadas.Cantidad} aceptadas, {problemas.Count} problemas, {reloj.ElapsedMilliseconds} ms");
        foreach (var problema in problemas.Take(20))
            Console.Error.WriteLine("  " + problema);
        return problemas.Count == 0 ? 0 : 1;

    case ["ambos", var textoSemilla] when ulong.TryParse(textoSemilla, out var semilla) && semilla > 0:
        // Los dos motores a la vez con créditos que no están grabados: la malla de opciones y otros 2.000 al azar.
        var antiguo = new MotorOpenCbs();
        var nuevo = new MotorNuevo(new(MotorAntiguo.Feriados.Select(DateOnly.FromDateTime)));
        int calculados = 0, conDiferencias = 0;
        foreach (var caso in Malla.Casos().Concat(CasosAlAzar.Lista(semilla)))
        {
            calculados++;
            var diferencias = Comparacion.Comparar(antiguo.Calcular(caso), nuevo.Calcular(MotorOpenCbs.AlNuevo(caso)));
            if (diferencias.Count > 0 && ++conDiferencias <= 20)
                Console.Error.WriteLine($"  {caso.Id}: {diferencias[0]} y {diferencias.Count - 1} más");
        }
        Console.WriteLine($"{calculados} casos, {conDiferencias} con diferencias, {reloj.ElapsedMilliseconds} ms");
        return conDiferencias == 0 ? 0 : 1;

    case ["errores", var elegidos, var alAzar, var salida, var salidaDatos]:
        var (texto, resumen, sinDetectar) = InformeDeErrores.Generar(ArchivoDeCasos.Leer(elegidos).Casos, ArchivoDeCasos.Leer(alAzar).Casos);
        File.WriteAllText(salida, texto, new UTF8Encoding(false));
        resumen.Guardar(salidaDatos);
        Console.WriteLine($"{ErroresPreparados.Lista.Count} errores preparados, {sinDetectar.Count} sin detectar, {reloj.ElapsedMilliseconds} ms");
        foreach (var nombre in sinDetectar)
            Console.Error.WriteLine("Sin detectar: " + nombre);
        return sinDetectar.Count == 0 ? 0 : 1;

    default:
        Console.Error.WriteLine("Uso: comparador antiguo <casos>... | comparador nuevo <aceptadas> <casos>... | comparador ambos <semilla> | comparador errores <elegidos> <azar> <informe> <datos>");
        return 2;
}

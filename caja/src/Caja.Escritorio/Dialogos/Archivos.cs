using System.IO;
using Microsoft.Win32;

namespace Caja.Escritorio.Dialogos;

/// <summary>Cuadros de Windows para abrir y guardar.</summary>
public static class Archivos
{
    public static string? Guardar(string nombre, string filtro)
    {
        foreach (var c in Path.GetInvalidFileNameChars()) nombre = nombre.Replace(c, '-');
        var d = new SaveFileDialog { FileName = nombre, Filter = filtro, AddExtension = true, OverwritePrompt = true };
        return d.ShowDialog() == true ? d.FileName : null;
    }

    public static string? Abrir(string filtro, string titulo)
    {
        var d = new OpenFileDialog { Filter = filtro, Title = titulo };
        return d.ShowDialog() == true ? d.FileName : null;
    }

    public static string? Carpeta(string titulo)
    {
        var d = new OpenFolderDialog { Title = titulo };
        return d.ShowDialog() == true ? d.FolderName : null;
    }
}

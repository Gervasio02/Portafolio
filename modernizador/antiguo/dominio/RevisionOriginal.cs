// Reemplaza a SolutionInfo.Template.cs, que OpenCBS completaba al compilar con un
// ejecutable incluido en su repositorio. Ese programa no se copia ni se usa aquí.
using System;

[assembly: AssemblyGitRevision("3474ff24f0d78e74e43f586a32c2601df39beba4")]

[AttributeUsage(AttributeTargets.Assembly)]
public class AssemblyGitRevision : Attribute
{
    public string Revision { get; set; }

    public AssemblyGitRevision(string rev)
    {
        Revision = rev;
    }
}

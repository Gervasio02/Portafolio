namespace Caja.Dominio;

/// <summary>Regla del negocio que no se cumple. El mensaje va directo a la pantalla: dice qué pasó y qué hacer.</summary>
public class ReglaException(string mensaje) : Exception(mensaje);

/// <summary>La acción necesita que el dueño ponga su PIN.</summary>
public sealed class FaltaPermisoException(Permiso permiso, string mensaje) : ReglaException(mensaje)
{
    public Permiso Permiso { get; } = permiso;
}

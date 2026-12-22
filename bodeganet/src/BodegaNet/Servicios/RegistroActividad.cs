using BodegaNet.Datos;
using BodegaNet.Dominio;

namespace BodegaNet.Servicios;

/// <summary>
/// Anota acciones en el mismo contexto de la operación: si la operación se
/// deshace, su anotación también.
/// </summary>
public sealed class RegistroActividad(BodegaDbContext db, SesionActual sesion, TimeProvider reloj)
{
    public void Anotar(CategoriaActividad categoria, string detalle, string? usuario = null, int? usuarioId = null) =>
        db.Actividades.Add(new Actividad
        {
            Fecha = reloj.GetUtcNow().UtcDateTime,
            Categoria = categoria,
            UsuarioId = usuarioId ?? sesion.UsuarioId,
            Usuario = Recortar(usuario ?? sesion.Nombre ?? "Sistema", 80),
            Detalle = Recortar(detalle, 400),
        });

    private static string Recortar(string texto, int largo) => texto.Length <= largo ? texto : texto[..(largo - 1)] + "…";
}

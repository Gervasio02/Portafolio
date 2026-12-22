using BodegaNet.Dominio;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace BodegaNet.Ayudas;

public static class ReglasEnFormulario
{
    /// <summary>Pone el mensaje junto al campo que lo causó o, si no tiene campo, arriba del formulario.</summary>
    public static void AgregarRegla(this ModelStateDictionary estado, ReglaInventarioException ex) =>
        estado.AddModelError(ex is ReglaCampoException campo ? $"Datos.{campo.Campo}" : string.Empty, ex.Message);
}
